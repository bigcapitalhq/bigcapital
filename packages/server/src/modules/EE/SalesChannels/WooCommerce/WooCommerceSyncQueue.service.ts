import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';

export const WOOCOMMERCE_SYNC_QUEUE = 'woocommerce-sync';
export const SCAN_JOB = 'scan';
export const SYNC_JOB = 'sync';
export const STOCK_JOB = 'stock';
export const runSyncWorker =
  process.env.NODE_ENV !== 'test' && process.env.JEST_WORKER_ID === undefined;

export interface WooCommerceSyncChange {
  orderId: string;
  marker: string;
}

export interface WooCommerceSyncJob {
  organizationId: string;
  change?: WooCommerceSyncChange;
}

const retryOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: true,
  removeOnFail: true,
};

@Injectable()
export class WooCommerceSyncQueue implements OnApplicationBootstrap {
  private readonly logger = new Logger(WooCommerceSyncQueue.name);

  /** Shares a single BullMQ queue across order reads and optional stock updates. */
  constructor(
    @InjectQueue(WOOCOMMERCE_SYNC_QUEUE) private readonly queue: Queue,
  ) {}

  /** Keeps test applications isolated from the installation's live scheduler. */
  async onApplicationBootstrap(): Promise<void> {
    if (!runSyncWorker) return;
    try {
      await this.registerScan();
    } catch {
      this.logger.error('Could not schedule the WooCommerce sync.');
    }
  }

  /** Upserts one quarter-hour schedule across server replicas and development restarts. */
  async registerScan(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SCAN_JOB,
      { pattern: '*/15 * * * *', tz: 'UTC' },
      { name: SCAN_JOB, opts: retryOptions },
    );
  }

  /** Coalesces pending scans or identical deliveries while preserving distinct changes to one order. */
  async enqueueTenant(
    organizationId: string,
    change?: WooCommerceSyncChange,
  ): Promise<void> {
    const data: WooCommerceSyncJob = { organizationId };
    if (change)
      data.change = { orderId: change.orderId, marker: change.marker };
    await this.queue.add(SYNC_JOB, data, {
      ...retryOptions,
      jobId: change
        ? `order-${organizationId}-${change.marker}`
        : `scan-${organizationId}`,
    });
  }

  /** Coalesces stock events into one writer per workspace, even across server replicas. */
  async enqueueStock(organizationId: string): Promise<void> {
    try {
      await this.queue.add(
        STOCK_JOB,
        { organizationId },
        {
          ...retryOptions,
          jobId: `stock-${organizationId}`,
        },
      );
    } catch {
      this.logger.warn(
        'Could not queue stock sync. The next scheduled scan will retry.',
      );
    }
  }
}
