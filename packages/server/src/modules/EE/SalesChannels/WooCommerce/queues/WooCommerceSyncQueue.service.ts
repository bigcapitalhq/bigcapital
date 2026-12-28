import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import wooCommerceConfig from '@/common/config/woocommerce';

export const WOOCOMMERCE_SYNC_QUEUE = 'woocommerce-sync';
export const SCAN_JOB = 'scan';
export const DISPATCH_JOB = 'dispatch';
export const SYNC_JOB = 'sync';
export const STOCK_JOB = 'stock';
// BullMQ evaluates both processor decorators before Nest can inject configuration.
export const runSyncWorker = wooCommerceConfig().workersEnabled;

export interface WooCommerceSyncChange {
  orderId: string;
  marker: string;
}

export interface WooCommerceSyncJob {
  organizationId: string;
  channelId?: number;
  change?: WooCommerceSyncChange;
}

export const retryOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: true,
  removeOnFail: true,
};

@Injectable()
export class WooCommerceSyncQueue implements OnApplicationBootstrap {
  private readonly logger = new Logger(WooCommerceSyncQueue.name);

  /**
   * Shares a single BullMQ queue across order reads and optional stock updates.
   */
  constructor(
    @InjectQueue(WOOCOMMERCE_SYNC_QUEUE) private readonly queue: Queue,
  ) {}

  /**
   * Keeps test applications isolated from the installation's live scheduler.
   */
  async onApplicationBootstrap(): Promise<void> {
    if (!runSyncWorker) return;
    try {
      await this.registerScan();
    } catch {
      this.logger.error('Could not schedule the WooCommerce sync.');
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
    change?: WooCommerceSyncChange,
  ): Promise<void> {
    const data: WooCommerceSyncJob = { organizationId, channelId };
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
