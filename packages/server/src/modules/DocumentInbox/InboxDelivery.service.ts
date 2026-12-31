import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { UniqueViolationError } from 'objection';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { inboxConfig, type InboxConfig } from './DocumentInbox.config';
import { InboxAccess, type InboxOwner } from './InboxAccess.service';
import { InboxJobs } from './InboxJobs.service';
import { supportedFile } from './InboxScanner.service';
import { automaticAllowed, InboxSettings } from './InboxSettings.service';
import { InboxFile } from './models/InboxFile';
import { InboxMessage } from './models/InboxMessage';
import type { InboxDelivery } from './ResendReceiving.service';

@Injectable()
export class InboxDeliveryService {
  private readonly logger = new Logger(InboxDeliveryService.name);

  /** Persist a complete, private receipt before handing it to a background worker. */
  constructor(
    @Inject(inboxConfig.KEY) private readonly config: InboxConfig,
    @Inject(InboxMessage.name)
    private readonly messages: TenantModelProxy<typeof InboxMessage>,
    @Inject(InboxFile.name)
    private readonly files: TenantModelProxy<typeof InboxFile>,
    private readonly access: InboxAccess,
    private readonly settings: InboxSettings,
    private readonly jobs: InboxJobs,
    private readonly uow: UnitOfWork,
  ) {}

  /** Acknowledge unknown and disabled addresses without revealing whether they exist. */
  async receive(delivery: InboxDelivery): Promise<void> {
    try {
      const owner = await this.access.resolve({ alias: delivery.alias });
      if (!owner?.inbox?.enabled) return;
      const { organizationId, userId, inbox, email } = owner;
      await this.access.inWorkspace(
        organizationId,
        /** Check the live role inside the routed workspace, independent of HTTP headers. */
        async () => {
          if (!(await this.access.canFile(userId))) return;
          await this.settings.revokeChangedEmail(inbox, email);
          const messageId = await this.record(owner, delivery);
          if (
            messageId &&
            (await this.files()
              .query()
              .findOne({ messageId, status: 'processing' }))
          ) {
            await this.jobs.process({
              organizationId,
              inboxId: inbox.id,
              messageId,
            });
          }
        },
      );
    } catch {
      this.logger.error(
        'Could not persist or queue an incoming document delivery.',
      );
      throw new ServiceUnavailableException('Delivery unavailable.');
    }
  }

  /** Deduplicate on the immutable Resend email ID and bound intake per inbox and workspace. */
  private async record(
    owner: InboxOwner,
    delivery: InboxDelivery,
  ): Promise<number | undefined> {
    const { emailId, sender, subject, receivedAt, expiresAt, omittedCount } =
      delivery;
    const inboxId = owner.inbox.id;
    try {
      return await this.uow.withTransaction(
        /** Lock a stable receipt while checking rolling limits and recording all its siblings. */
        async (trx) => {
          const previous = await this.messages()
            .query(trx)
            .findOne({ inboxId, emailId });
          if (previous) return previous.id;
          await this.messages()
            .query(trx)
            .select('id')
            .orderBy('id')
            .first()
            .forUpdate();
          const recent = this.messages()
            .query(trx)
            .where('createdAt', '>', new Date(Date.now() - 3600000));
          if (
            (await recent.clone().where({ inboxId }).resultSize()) >= 60 ||
            (await recent.resultSize()) >= 600
          ) {
            this.logger.warn('Document inbox delivery rate exceeded.');
            return;
          }
          const automatic =
            this.config.allowAutomatic &&
            automaticAllowed(owner.inbox, owner.email, receivedAt);
          const message = await this.messages().query(trx).insert({
            inboxId,
            emailId,
            sender,
            subject,
            receivedAt,
            expiresAt,
            omittedCount,
            automatic,
          });
          for (const file of delivery.files) {
            const supported = supportedFile(file.fileName, file.mimeType);
            await this.files()
              .query(trx)
              .insert({
                ...file,
                messageId: message.id,
                status: supported ? 'processing' : 'blocked',
                reason: supported ? null : 'unsupported',
              });
          }
          return message.id;
        },
        undefined,
        IsolationLevel.READ_COMMITTED,
      );
    } catch (error) {
      if (!(error instanceof UniqueViolationError)) throw error;
      const existing = await this.messages()
        .query()
        .findOne({ inboxId, emailId });
      if (!existing) throw error;
      return existing.id;
    }
  }
}
