import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { ChannelSyncProcessor } from '../../shared/processors/ChannelSync.processor';
import {
  WOOCOMMERCE_SYNC_QUEUE,
  WooCommerceSyncQueue,
  runSyncWorker,
  type WooCommerceSyncJob,
} from '../queues/WooCommerceSyncQueue.service';

@Processor(WOOCOMMERCE_SYNC_QUEUE, { autorun: runSyncWorker, concurrency: 4 })
export class WooCommerceSyncProcessor extends WorkerHost {
  /** Bind the existing WooCommerce queue to its shared worker. */
  constructor(
    private readonly queue: WooCommerceSyncQueue,
    private readonly processor: ChannelSyncProcessor,
  ) {
    super();
  }

  /** Process pending and new jobs with the provider bound to this queue. */
  process(job: Job<WooCommerceSyncJob>): Promise<void> {
    return this.processor.process(this.queue, job);
  }
}
