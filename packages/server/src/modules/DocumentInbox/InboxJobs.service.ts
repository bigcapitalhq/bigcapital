import { InjectQueue } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  INBOX_QUEUE,
  inboxConfig,
  type InboxConfig,
} from './DocumentInbox.config';

export interface ReceiptJob {
  organizationId: string;
  inboxId: number;
  messageId: number;
}

@Injectable()
export class InboxJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(InboxJobs.name);

  /** Keep provider IDs, addresses, subjects and download links out of Redis. */
  constructor(
    @InjectQueue(INBOX_QUEUE) private readonly queue: Queue,
    @Inject(inboxConfig.KEY) private readonly config: InboxConfig,
  ) {}

  /** Periodically recover committed receipts and cleanup work missed during outages. */
  async onApplicationBootstrap(): Promise<void> {
    if (
      !this.config.configured &&
      process.env.DOCUMENT_INBOX_ENABLED === 'true'
    ) {
      this.logger.warn(
        'Document inbox disabled. Check receiving domain, API key, signing secret, scanner and S3 settings.',
      );
    }
    if (this.config.configured)
      await this.queue.upsertJobScheduler(
        'inbox-maintenance',
        { pattern: '*/15 * * * *' },
        { name: 'sweep', data: {} },
      );
  }

  /** Coalesce provider retries while the original delivery is still being processed. */
  async process(data: ReceiptJob): Promise<void> {
    await this.queue.add('process', data, {
      jobId: 'process-' + data.inboxId + '-' + data.messageId,
    });
  }

  /** Expedite a discard while leaving its key persisted for the periodic recovery job. */
  async cleanup(data: ReceiptJob): Promise<void> {
    try {
      await this.queue.add('cleanup', data);
    } catch {
      this.logger.warn('Inbox cleanup deferred until next maintenance pass.');
    }
  }
}
