import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, ForbiddenException } from '@nestjs/common';
import type { Knex } from 'knex';
import { UploadDocument } from '@/modules/Attachments/UploadDocument';
import { DocumentModel } from '@/modules/Attachments/models/Document.model';
import { S3StorageService } from '@/modules/S3/S3Storage.service';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { inboxConfig, type InboxConfig } from './DocumentInbox.config';
import { InboxAccess, type InboxOwner } from './InboxAccess.service';
import { automaticAllowed } from './InboxSettings.service';
import { InboxFile, type InboxReason } from './models/InboxFile';
import { InboxMessage } from './models/InboxMessage';

const INBOX_BYTES = 250 * 1024 ** 2;
const WORKSPACE_BYTES = 2 * 1024 ** 3;

@Injectable()
export class InboxFiling {
  /** Coordinate private storage reservations and transfer object ownership to Documents. */
  constructor(
    @Inject(inboxConfig.KEY) private readonly config: InboxConfig,
    @Inject(InboxMessage.name)
    private readonly messages: TenantModelProxy<typeof InboxMessage>,
    @Inject(InboxFile.name)
    private readonly files: TenantModelProxy<typeof InboxFile>,
    @Inject(DocumentModel.name)
    private readonly documents: TenantModelProxy<typeof DocumentModel>,
    private readonly access: InboxAccess,
    private readonly storage: S3StorageService,
    private readonly upload: UploadDocument,
    private readonly uow: UnitOfWork,
  ) {}

  /** Select only this user's unexpired files, including for direct-ID actions. */
  owned(inboxId: number, trx?: Knex.Transaction) {
    return this.files()
      .query(trx)
      .whereIn(
        'messageId',
        this.messages()
          .query(trx)
          .select('id')
          .where({ inboxId })
          .where('expiresAt', '>', new Date()),
      );
  }

  /** Store a scanned object once, then decide its destination under a fresh permission check. */
  async store(
    owner: InboxOwner,
    message: InboxMessage,
    file: InboxFile,
    bytes: Buffer,
    authenticated: boolean,
  ): Promise<void> {
    const fileHash = createHash('sha256').update(bytes).digest('hex');
    const key = await this.reserve(owner, file.id, bytes.length, fileHash);
    if (!key) return;
    await this.storage.uploadObject({
      key,
      body: bytes,
      contentType: file.mimeType,
    });
    const accepted = await this.uow.withTransaction(
      /** Serialize duplicate detection for simultaneous messages with identical attachments. */
      async (trx) => {
        await this.lockWorkspace(trx);
        const current = await this.owned(message.inboxId, trx)
          .findById(file.id)
          .forUpdate();
        if (!current || current.status === 'discarded') return false;
        if (current.status !== 'processing' || current.fileKey !== key)
          return true;
        const previous = await this.owned(message.inboxId, trx)
          .select('id')
          .where({ fileHash })
          .whereNot('id', file.id)
          .whereIn('status', ['pending', 'filed', 'discarded'])
          .first();
        const fresh = await this.recheck(owner, trx);
        let reason: InboxReason | null = null;
        if (previous) reason = 'duplicate';
        else if (message.automatic && message.sender !== fresh.email)
          reason = 'other_sender';
        else if (message.automatic && !authenticated) reason = 'unverified';
        if (
          !reason &&
          message.automatic &&
          authenticated &&
          this.config.allowAutomatic &&
          fresh.inbox.alias === owner.inbox.alias &&
          automaticAllowed(fresh.inbox, fresh.email, message.receivedAt)
        ) {
          await this.file(current, true, trx);
        } else {
          await this.files()
            .query(trx)
            .findById(file.id)
            .patch({ status: 'pending', reason });
        }
        return true;
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
    if (!accepted && !(await this.documents().query().findOne({ key })))
      await this.storage.deleteObject(key);
  }

  /** Return the original document ID when a submission is repeated after success. */
  async submit(owner: InboxOwner, fileId: number): Promise<number | null> {
    return this.uow.withTransaction(
      /** A lock across the document insert and inbox update prevents concurrent double filing. */
      async (trx) => {
        const file = await this.owned(owner.inbox.id, trx)
          .findById(fileId)
          .forUpdate();
        if (file?.status === 'filed') return file.documentId;
        if (file?.status !== 'pending') return null;
        await this.recheck(owner, trx);
        return this.file(file, false, trx);
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }

  /** Give the ordinary document library sole ownership of this key in the same commit. */
  private async file(
    file: InboxFile,
    automatic: boolean,
    trx: Knex.Transaction,
  ): Promise<number> {
    if (!file.fileKey || !file.size)
      throw new Error('Missing private document.');
    const document = await this.upload.upload(
      {
        key: file.fileKey,
        originalname: file.fileName,
        mimetype: file.mimeType,
        size: file.size,
      },
      trx,
    );
    await this.files().query(trx).findById(file.id).patch({
      status: 'filed',
      reason: null,
      automatic,
      documentId: document.id,
      fileKey: null,
    });
    return document.id;
  }

  /** Recheck the route, user and live tenant role immediately before exposing a file. */
  private async recheck(
    owner: InboxOwner,
    trx: Knex.Transaction,
  ): Promise<InboxOwner> {
    const fresh = await this.access.resolve({ id: owner.inbox.id });
    if (
      !fresh ||
      fresh.organizationId !== owner.organizationId ||
      fresh.userId !== owner.userId ||
      !(await this.access.canFile(fresh.userId, trx))
    ) {
      throw new ForbiddenException();
    }
    return fresh;
  }

  /** Serialize short quota and duplicate decisions on the first existing workspace receipt. */
  private async lockWorkspace(trx: Knex.Transaction): Promise<void> {
    await this.messages()
      .query(trx)
      .select('id')
      .orderBy('id')
      .first()
      .forUpdate();
  }

  /** Persist the key and bytes before S3 upload so recovery can always find an interrupted write. */
  private async reserve(
    owner: InboxOwner,
    id: number,
    size: number,
    fileHash: string,
  ): Promise<string | undefined> {
    return this.uow.withTransaction(
      /** Use one short transaction without holding a database lock during S3 requests. */
      async (trx) => {
        await this.lockWorkspace(trx);
        const current = await this.owned(owner.inbox.id, trx)
          .findById(id)
          .forUpdate();
        if (current?.status !== 'processing') return;
        if (current.fileKey) {
          if (current.fileHash !== fileHash)
            throw new Error('Attachment changed.');
          return current.fileKey;
        }
        const usage = this.files().query(trx).whereNotNull('fileKey');
        const personal = await usage
          .clone()
          .whereIn(
            'messageId',
            this.messages()
              .query(trx)
              .select('id')
              .where({ inboxId: owner.inbox.id }),
          )
          .sum('size as size')
          .first();
        const workspace = await usage.sum('size as size').first();
        if (
          Number(personal.size) + size > INBOX_BYTES ||
          Number(workspace.size) + size > WORKSPACE_BYTES
        ) {
          await this.files()
            .query(trx)
            .findById(id)
            .patch({ status: 'blocked', reason: 'capacity', size });
          return;
        }
        const fileKey = owner.organizationId + '/' + randomUUID();
        await this.files()
          .query(trx)
          .findById(id)
          .patch({ fileKey, fileHash, size });
        return fileKey;
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }
}
