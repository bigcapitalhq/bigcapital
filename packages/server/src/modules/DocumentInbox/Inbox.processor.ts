import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import {
  inboxConfig,
  INBOX_QUEUE,
  MAX_BYTES,
  type InboxConfig,
} from './DocumentInbox.config';
import { InboxAccess, type InboxOwner } from './InboxAccess.service';
import { InboxCleanup } from './InboxCleanup.service';
import { InboxFiling } from './InboxFiling.service';
import type { ReceiptJob } from './InboxJobs.service';
import { InboxScanner } from './InboxScanner.service';
import { automaticAllowed } from './InboxSettings.service';
import { DocumentInbox } from './models/DocumentInbox';
import { InboxFile } from './models/InboxFile';
import { InboxMessage } from './models/InboxMessage';
import { ResendReceiving, type Download } from './ResendReceiving.service';

@Processor(INBOX_QUEUE, { concurrency: 2 })
export class InboxProcessor extends WorkerHost {
  private readonly logger = new Logger(InboxProcessor.name);

  /** Bind jobs to current memberships before accessing tenant data or contacting Resend. */
  constructor(
    @Inject(inboxConfig.KEY) private readonly config: InboxConfig,
    @Inject(TenantModel.name) private readonly tenants: typeof TenantModel,
    @Inject(UserTenant.name) private readonly memberships: typeof UserTenant,
    @Inject(DocumentInbox.name) private readonly inboxes: typeof DocumentInbox,
    @Inject(InboxMessage.name)
    private readonly messages: TenantModelProxy<typeof InboxMessage>,
    @Inject(InboxFile.name)
    private readonly files: TenantModelProxy<typeof InboxFile>,
    private readonly access: InboxAccess,
    private readonly resend: ResendReceiving,
    private readonly scanner: InboxScanner,
    private readonly filing: InboxFiling,
    private readonly cleanup: InboxCleanup,
  ) {
    super();
  }

  /** Send only generic errors to Redis, since provider and storage errors may contain credentials. */
  async process(job: Job<ReceiptJob>): Promise<void> {
    try {
      if (job.name === 'sweep') return await this.sweep();
      const { organizationId, inboxId, messageId } = job.data;
      if (job.name === 'cleanup') {
        const tenant = await this.tenants.query().findOne({ organizationId });
        if (tenant?.isReady)
          await this.access.inWorkspace(
            organizationId,
            /** Discard remains effective even if its requester subsequently loses access. */
            () => this.cleanup.release(job.data),
          );
        return;
      }
      const owner = await this.access.resolve({ id: inboxId });
      if (!owner || owner.organizationId !== organizationId) return;
      await this.access.inWorkspace(
        organizationId,
        /** Rebuild isolated tenant proxies for every delivery attempt. */
        async () => {
          const message = await this.messages()
            .query()
            .findOne({ id: messageId, inboxId })
            .withGraphFetched('files');
          if (!message) return;
          if (+message.expiresAt <= Date.now())
            return this.cleanup.release(job.data, true);
          if (!(await this.access.canFile(owner.userId)))
            return this.fail(messageId);
          try {
            if (!this.config.configured)
              throw new Error('Receiving is unavailable.');
            await this.processFiles(owner, message);
          } catch {
            if (job.attemptsMade + 1 < (job.opts.attempts || 1))
              throw new Error('Retry delivery.');
            await this.fail(messageId);
          }
        },
      );
    } catch {
      this.logger.warn(
        'Document inbox job will be retried or recovered by maintenance.',
      );
      throw new Error('Document inbox job failed.');
    }
  }

  /** Preserve successful siblings when an individual download, scan or storage request fails. */
  private async processFiles(
    owner: InboxOwner,
    message: InboxMessage,
  ): Promise<void> {
    if (
      !message.files.some(
        /** Skip completed messages on webhook replay. */
        (file) => file.status === 'processing',
      )
    )
      return;
    const links = await this.resend.attachments(message.emailId);
    const authenticated = Boolean(
      message.automatic &&
        this.config.allowAutomatic &&
        message.sender === owner.email &&
        automaticAllowed(owner.inbox, owner.email, message.receivedAt) &&
        (await this.resend.authenticated(
          message.emailId,
          owner.inbox.alias,
          owner.email,
        )),
    );
    // A previously missing part must not consume bytes already used by a later sibling.
    let remaining = MAX_BYTES;
    for (const file of message.files) {
      if (file.status !== 'processing' && file.reason !== 'too_large') {
        remaining -= file.size || 0;
      }
    }
    let failed = false;
    for (const file of message.files) {
      if (file.status !== 'processing') continue;
      try {
        const link =
          links.get(file.attachmentId) ??
          (await this.resend.attachment(message.emailId, file.attachmentId));
        const allowed = link.size <= remaining;
        if (allowed) remaining -= link.size;
        await this.processFile(
          owner,
          message,
          file,
          link,
          allowed,
          authenticated,
        );
      } catch {
        failed = true;
      }
    }
    if (failed) throw new Error('Retry incomplete attachments.');
  }

  /** Apply per-message limits before streaming any bytes and scan before storage or preview. */
  private async processFile(
    owner: InboxOwner,
    message: InboxMessage,
    file: InboxFile,
    link: Download,
    allowed: boolean,
    authenticated: boolean,
  ): Promise<void> {
    const bytes =
      allowed && link.size ? await this.resend.download(link) : undefined;
    const reason = !allowed
      ? 'too_large'
      : !bytes
        ? 'empty'
        : await this.scanner.inspect(bytes, file.mimeType);
    if (reason) {
      await this.files()
        .query()
        .where({ id: file.id, status: 'processing' })
        .patch({
          status: 'blocked',
          reason,
          size: Math.min(link.size, 4294967295),
        });
      return;
    }
    await this.filing.store(owner, message, file, bytes, authenticated);
  }

  /** Leave unavailable attachments visible for explicit manual retry after automatic attempts end. */
  private async fail(messageId: number): Promise<void> {
    await this.files()
      .query()
      .where({ messageId, status: 'processing' })
      .patch({ status: 'failed', reason: 'unavailable' });
    this.logger.warn('Document inbox attachments require manual retry.');
  }

  /** Visit workspaces with an inbox and periodically collect receipts left by deleted memberships. */
  private async sweep(): Promise<void> {
    const tenants = this.tenants
      .query()
      .select('organizationId')
      .whereNotNull('initializedAt')
      .whereNotNull('seededAt')
      .where(
        /** Leave workspaces which are being dropped to their deletion worker. */
        (query) => query.where('isDeleting', false).orWhereNull('isDeleting'),
      );
    const now = new Date();
    if (now.getUTCHours() !== 0 || now.getUTCMinutes() >= 15) {
      tenants.whereIn(
        'id',
        this.memberships
          .query()
          .select('tenantId')
          .whereIn('id', this.inboxes.query().select('membershipId')),
      );
    }
    for (const { organizationId } of await tenants) {
      try {
        await this.cleanup.maintain(organizationId);
      } catch {
        this.logger.error(
          'Document inbox maintenance could not finish for one workspace.',
        );
      }
    }
  }
}
