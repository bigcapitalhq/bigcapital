import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { S3StorageService } from '@/modules/S3/S3Storage.service';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { inboxConfig, type InboxConfig } from './DocumentInbox.config';
import type {
  DocumentInboxDto,
  InboxActionResultDto,
  ReceivedMessagesDto,
  ReceivedMessagesQueryDto,
} from './DocumentInbox.dto';
import { InboxAccess, type InboxOwner } from './InboxAccess.service';
import { InboxFiling } from './InboxFiling.service';
import { InboxJobs } from './InboxJobs.service';
import { InboxSettings } from './InboxSettings.service';
import { InboxFile } from './models/InboxFile';
import { InboxMessage } from './models/InboxMessage';

@Injectable()
export class InboxReview {
  private readonly logger = new Logger(InboxReview.name);

  /** Project only owner-visible metadata and keep storage keys private until filing. */
  constructor(
    @Inject(inboxConfig.KEY) private readonly config: InboxConfig,
    @Inject(InboxMessage.name)
    private readonly messages: TenantModelProxy<typeof InboxMessage>,
    @Inject(InboxFile.name)
    private readonly files: TenantModelProxy<typeof InboxFile>,
    private readonly access: InboxAccess,
    private readonly settings: InboxSettings,
    private readonly filing: InboxFiling,
    private readonly jobs: InboxJobs,
    private readonly storage: S3StorageService,
  ) {}

  /** Return lightweight counts and revisions for the Documents toolbar. */
  async summary(): Promise<DocumentInboxDto> {
    const { inbox, email } = this.access.current();
    const base: DocumentInboxDto = {
      available: Boolean(this.config.enabled || inbox),
      receiving: this.config.enabled,
      enabled: Boolean(inbox?.enabled),
      accountEmail: email,
      allowAutomatic: this.config.allowAutomatic,
      automatic: false,
      pendingCount: 0,
      processingCount: 0,
    };
    if (!inbox) return base;
    await this.settings.revokeChangedEmail(inbox, email);
    const owned = this.filing.owned(inbox.id);
    const [pendingCount, processingCount, document, latest] = await Promise.all(
      [
        owned.clone().where({ status: 'pending' }).resultSize(),
        owned.clone().where({ status: 'processing' }).resultSize(),
        owned
          .clone()
          .whereNotNull('documentId')
          .select('documentId')
          .orderBy('documentId', 'desc')
          .first(),
        this.messages()
          .query()
          .where({ inboxId: inbox.id })
          .where('expiresAt', '>', new Date())
          .select('id')
          .orderBy('id', 'desc')
          .first(),
      ],
    );
    return {
      ...base,
      pendingCount,
      processingCount,
      address: this.config.domain
        ? inbox.alias + '@' + this.config.domain
        : undefined,
      automatic:
        inbox.automaticEmail === email && Boolean(inbox.automaticSince),
      latestDocumentId: document?.documentId,
      latestMessageId: latest?.id,
    };
  }

  /** Group attachments under the original message, with an optional view for actionable files. */
  async list({
    page = 1,
    view = 'all',
  }: ReceivedMessagesQueryDto): Promise<ReceivedMessagesDto> {
    const inboxId = this.access.currentInbox().id;
    const query = this.messages()
      .query()
      .where({ inboxId })
      .where('expiresAt', '>', new Date());
    if (view === 'pending')
      query.whereIn(
        'id',
        this.files()
          .query()
          .select('messageId')
          .whereIn('status', ['pending', 'processing', 'failed']),
      );
    const pageSize = 12;
    const { results, total } = await query
      .orderBy('receivedAt', 'desc')
      .orderBy('id', 'desc')
      .withGraphFetched('files.document')
      .page(page - 1, pageSize);
    return {
      total,
      pageSize,
      messages: results.map(
        /** Exclude provider identifiers and the body of the original email. */
        ({
          id,
          sender,
          subject,
          receivedAt,
          expiresAt,
          omittedCount,
          files,
        }) => ({
          id,
          sender,
          subject,
          receivedAt,
          expiresAt,
          omittedCount,
          files: files.map(
            /** Only filed items with an existing document can expose a shared document key. */
            (file) => ({
              id: file.id,
              fileName: file.fileName,
              mimeType: file.mimeType,
              size: file.size ?? undefined,
              status: file.status,
              reason: file.reason ?? undefined,
              automatic: Boolean(file.automatic),
              documentKey:
                file.status === 'filed' ? file.document?.key : undefined,
            }),
          ),
        }),
      ),
    };
  }

  /** Authorize private previews against the current membership and unexpired pending state. */
  async preview(id: number) {
    const file = await this.filing
      .owned(this.access.currentInbox().id)
      .findOne({ id, status: 'pending' });
    if (!file?.fileKey) throw new NotFoundException('File not found.');
    return {
      mimeType: file.mimeType,
      bytes: await this.storage.getObjectBuffer(file.fileKey),
    };
  }

  /** Resume one failed file without reprocessing successful siblings. */
  async retry(id: number): Promise<void> {
    if (!this.config.configured) throw new ServiceUnavailableException();
    const { organizationId } = this.access.current();
    const inboxId = this.access.currentInbox().id;
    const file = await this.filing
      .owned(inboxId)
      .findOne({ id, status: 'failed' });
    if (!file) throw new NotFoundException('File not found.');
    const changed = await this.files()
      .query()
      .where({ id, status: 'failed' })
      .patch({ status: 'processing', reason: null });
    if (!changed) return;
    try {
      await this.jobs.process({
        organizationId,
        inboxId,
        messageId: file.messageId,
      });
    } catch {
      await this.files()
        .query()
        .where({ id, status: 'processing' })
        .patch({ status: 'failed', reason: 'unavailable' });
      throw new ServiceUnavailableException();
    }
  }

  /** Commit each item independently, preserving other selections on partial success. */
  async act(
    ids: number[],
    action: 'submit' | 'discard',
  ): Promise<InboxActionResultDto[]> {
    const owner = this.access.current();
    this.access.currentInbox();
    const results: InboxActionResultDto[] = [];
    for (const fileId of ids) {
      try {
        if (action === 'discard') {
          results.push({ fileId, success: await this.discard(owner, fileId) });
        } else {
          const documentId = await this.filing.submit(owner, fileId);
          results.push({
            fileId,
            success: Boolean(documentId),
            documentId: documentId ?? undefined,
          });
        }
      } catch {
        this.logger.warn('A document inbox action could not be completed.');
        results.push({ fileId, success: false });
      }
    }
    return results;
  }

  /** Only transition pending or failed files, leaving an already filed object untouched. */
  private async discard(owner: InboxOwner, id: number): Promise<boolean> {
    const inboxId = owner.inbox.id;
    const file = await this.filing.owned(inboxId).findById(id);
    if (!file) return false;
    if (file.status === 'discarded') return true;
    const changed = await this.files()
      .query()
      .where({ id })
      .whereIn('status', ['pending', 'failed'])
      .patch({ status: 'discarded', reason: null });
    if (changed && file.fileKey)
      await this.jobs.cleanup({
        organizationId: owner.organizationId,
        inboxId,
        messageId: file.messageId,
      });
    return Boolean(changed);
  }
}
