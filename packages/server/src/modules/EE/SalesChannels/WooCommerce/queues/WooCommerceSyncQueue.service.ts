import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import wooCommerceConfig from '@/common/config/woocommerce';
import { ChannelSyncQueue } from '../../shared/queues/ChannelSyncQueue.service';
import { wooCommerceProvider, wooCommerceRules } from '../WooCommerceRules';

export {
  DISPATCH_JOB,
  SCAN_JOB,
  STOCK_JOB,
  SYNC_JOB,
  retryOptions,
  type ChannelSyncChange as WooCommerceSyncChange,
  type ChannelSyncJob as WooCommerceSyncJob,
} from '../../shared/queues/ChannelSyncQueue.service';

export const WOOCOMMERCE_SYNC_QUEUE = 'woocommerce-sync';
// BullMQ evaluates both processor decorators before Nest can inject configuration.
export const runSyncWorker = wooCommerceConfig().workersEnabled;

@Injectable()
export class WooCommerceSyncQueue extends ChannelSyncQueue {
  /** Bind sync jobs and their schedule to the existing WooCommerce queue. */
  constructor(@InjectQueue(WOOCOMMERCE_SYNC_QUEUE) queue: Queue) {
    super(queue, wooCommerceProvider.id, wooCommerceRules.name, runSyncWorker);
  }
}
