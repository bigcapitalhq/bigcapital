import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Knex } from 'knex';
import { TenantConnectionFactory } from '@/modules/Analytics/services/TenantConnectionFactory';
import { S3StorageService } from '@/modules/S3/S3Storage.service';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { InboxJobs, type ReceiptJob } from './InboxJobs.service';
import { DocumentInbox } from './models/DocumentInbox';
import { InboxFile } from './models/InboxFile';
import { InboxMessage } from './models/InboxMessage';

@Injectable()
export class InboxCleanup {
  private readonly logger = new Logger(InboxCleanup.name);

  /** Keep private keys until object deletion succeeds so failed cleanup can resume. */
  constructor(
    @Inject(DocumentInbox.name) private readonly inboxes: typeof DocumentInbox,
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly connections: TenantConnectionFactory,
    private readonly jobs: InboxJobs,
    private readonly storage: S3StorageService,
  ) {}

  /** Close each maintenance connection before visiting the next workspace. */
  async maintain(organizationId: string): Promise<void> {
    const db = this.connections.createTenantKnex(organizationId);
    try {
      await this.recover(organizationId, db);
    } finally {
      await db.destroy();
    }
  }

  /** Find expired receipts, deleted memberships, interrupted downloads and discarded objects. */
  private async recover(organizationId: string, db: Knex): Promise<void> {
    const owners = await InboxMessage.query(db).distinct('inboxId');
    if (!owners.length) return;
    const orphanIds = new Set(
      owners.map(
        /** Look up only memberships with local receipts. */
        (owner) => owner.inboxId,
      ),
    );
    const active = await this.inboxes
      .query()
      .select('id')
      .whereIn('id', [...orphanIds]);
    // An inbox row disappears when its membership is removed. Only expire
    // confirmed orphans, since new inboxes can arrive during the system query.
    for (const { id } of active) orphanIds.delete(id);
    const cutoff = new Date(Date.now() - 15 * 60000);
    const interrupted = InboxFile.query(db)
      .select('messageId')
      .where({ status: 'processing' })
      .where('updatedAt', '<', cutoff);
    const unreleased = InboxFile.query(db)
      .select('messageId')
      .where({ status: 'discarded' })
      .whereNotNull('fileKey');
    const receipts = await InboxMessage.query(db)
      .where('expiresAt', '<=', new Date())
      .orWhereIn('inboxId', [...orphanIds])
      .orWhereIn('id', interrupted)
      .orWhereIn('id', unreleased)
      .orderBy('id')
      .limit(500);
    for (const receipt of receipts) {
      const job = {
        organizationId,
        messageId: receipt.id,
        inboxId: receipt.inboxId,
      };
      try {
        const expired =
          +receipt.expiresAt <= Date.now() || orphanIds.has(receipt.inboxId);
        await this.release(job, expired, db);
        if (
          !expired &&
          (await InboxFile.query(db).findOne({
            messageId: receipt.id,
            status: 'processing',
          }))
        ) {
          await this.jobs.process(job);
        }
      } catch {
        this.logger.warn(
          'Document inbox receipt recovery deferred until the next maintenance pass.',
        );
      }
    }
  }

  /** Mark expired files terminal under lock and release only keys still owned by the inbox. */
  async release(
    { messageId, inboxId }: Pick<ReceiptJob, 'messageId' | 'inboxId'>,
    expire = false,
    db: Knex = this.tenantDb(),
  ): Promise<void> {
    const items = await db.transaction(
      /** Serialize expiration with filing so a committed document never loses its object. */
      async (trx) => {
        const message = await InboxMessage.query(trx)
          .findOne({ id: messageId, inboxId })
          .forUpdate();
        if (!message) return [];
        if (expire) {
          await InboxFile.query(trx)
            .where({ messageId })
            .whereNot('status', 'filed')
            .patch({ status: 'discarded' });
        }
        return InboxFile.query(trx)
          .where({ messageId, status: 'discarded' })
          .whereNotNull('fileKey');
      },
      { isolationLevel: IsolationLevel.READ_COMMITTED },
    );
    for (const { id, fileKey } of items) {
      await this.storage.deleteObject(fileKey);
      await InboxFile.query(db)
        .where({ id, fileKey, status: 'discarded' })
        .patch({ fileKey: null });
    }
    if (expire)
      await InboxMessage.query(db).where({ id: messageId, inboxId }).delete();
  }

  /** Release private objects before the workspace deletion worker drops this tenant database. */
  async removeWorkspace(): Promise<void> {
    const db = this.tenantDb();
    let receipts: InboxMessage[];
    do {
      try {
        receipts = await InboxMessage.query(db)
          .select('id', 'inboxId')
          .limit(100);
      } catch (error) {
        // Workspaces can be deleted before the inbox migration has ever run.
        if (error.nativeError?.code === 'ER_NO_SUCH_TABLE') return;
        throw error;
      }
      for (const message of receipts)
        await this.release(
          { messageId: message.id, inboxId: message.inboxId },
          true,
        );
    } while (receipts.length === 100);
  }
}
