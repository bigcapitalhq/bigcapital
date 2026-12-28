import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { SalesChannelProvider } from '@/modules/SalesChannels/ChannelIdentifiers';

export const SCAN_JOB = 'scan';
export const DISPATCH_JOB = 'dispatch';
export const SYNC_JOB = 'sync';
export const STOCK_JOB = 'stock';

export interface ChannelSyncChange {
  orderId: string;
  marker: string;
}

export interface ChannelSyncJob {
  organizationId: string;
  channelId?: number;
  change?: ChannelSyncChange;
}

export const retryOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: true,
  removeOnFail: true,
};

export class ChannelSyncQueue implements OnApplicationBootstrap {
  private readonly logger = new Logger(this.constructor.name);

  /**
   * Shares a single BullMQ queue across order reads and optional stock updates.
   */
  constructor(
    private readonly queue: Queue,
    readonly provider: SalesChannelProvider,
    readonly providerName: string,
    private readonly workersEnabled: boolean,
  ) {}

  /**
   * Keeps test applications isolated from the installation's live scheduler.
   */
  async onApplicationBootstrap(): Promise<void> {
    if (!this.workersEnabled) return;
    try {
      await this.registerScan();
    } catch {
      this.logger.error(`Could not schedule the ${this.providerName} sync.`);
    }
  }

  /**
   * Upserts one quarter-hour schedule across server replicas and development restarts.
   */
  async registerScan(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SCAN_JOB,
      { pattern: '*/15 * * * *', tz: 'UTC' },
      { name: SCAN_JOB, opts: retryOptions },
    );
  }

  /**
   * Discovers connected stores inside a licensed tenant worker.
   */
  async enqueueTenant(organizationId: string): Promise<void> {
    await this.queue.add(
      DISPATCH_JOB,
      { organizationId },
      {
        ...retryOptions,
        jobId: `dispatch-${organizationId}`,
      },
    );
  }

  /**
   * Coalesces pending scans or identical deliveries while preserving distinct changes to one order.
   */
  async enqueueStore(
    organizationId: string,
    channelId: number,
    change?: ChannelSyncChange,
  ): Promise<void> {
    const data: ChannelSyncJob = { organizationId, channelId };
    if (change)
      data.change = { orderId: change.orderId, marker: change.marker };
    await this.queue.add(SYNC_JOB, data, {
      ...retryOptions,
      jobId: change
        ? `order-${organizationId}-${channelId}-${change.marker}`
        : `scan-${organizationId}-${channelId}`,
    });
  }

  /**
   * Coalesces stock events into one writer per connection, even across server replicas.
   */
  async enqueueStock(organizationId: string, channelId: number): Promise<void> {
    try {
      await this.queue.add(
        STOCK_JOB,
        { organizationId, channelId },
        {
          ...retryOptions,
          jobId: `stock-${organizationId}-${channelId}`,
        },
      );
    } catch {
      this.logger.warn(
        'Could not queue stock sync. The next scheduled scan will retry.',
      );
    }
  }
}
