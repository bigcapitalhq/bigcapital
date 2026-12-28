import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { ChannelAutoPostProcessor } from '../../shared/processors/ChannelAutoPost.processor';
import {
  WOOCOMMERCE_AUTO_POST_QUEUE,
  WooCommerceAutoPostQueue,
  type WooCommerceAutoPostJob,
} from '../queues/WooCommerceAutoPostQueue.service';
import { runSyncWorker } from '../queues/WooCommerceSyncQueue.service';

@Processor(WOOCOMMERCE_AUTO_POST_QUEUE, {
  autorun: runSyncWorker,
  concurrency: 2,
})
export class WooCommerceAutoPostProcessor extends WorkerHost {
  /** Bind the existing WooCommerce queue to its shared worker. */
  constructor(
    private readonly queue: WooCommerceAutoPostQueue,
    private readonly processor: ChannelAutoPostProcessor,
  ) {
    super();
  }

  /** Process pending and new jobs with the provider bound to this queue. */
  process(job: Job<WooCommerceAutoPostJob>): Promise<void> {
    return this.processor.process(this.queue, job);
  }
}
