import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import {
  FIND_READY_JOB,
  POST_ORDER_JOB,
  WOOCOMMERCE_AUTO_POST_QUEUE,
  WooCommerceAutoPostQueue,
  type WooCommerceAutoPostJob,
} from '../queues/WooCommerceAutoPostQueue.service';
import { WooCommerceConnector } from '../WooCommerceConnector';
import { WooCommerceJobContext } from '../services/WooCommerceJobContext.service';
import { runSyncWorker } from '../queues/WooCommerceSyncQueue.service';

@Processor(WOOCOMMERCE_AUTO_POST_QUEUE, {
  autorun: runSyncWorker,
  concurrency: 2,
})
export class WooCommerceAutoPostProcessor extends WorkerHost {
  private readonly logger = new Logger(WooCommerceAutoPostProcessor.name);

  /**
   * Keep order discovery and individual posting attempts independent of sync workers.
   */
  constructor(
    private readonly context: WooCommerceJobContext,
    private readonly queue: WooCommerceAutoPostQueue,
    private readonly channels: SalesChannelsApplication,
    private readonly woo: WooCommerceConnector,
  ) {
    super();
  }

  /**
   * Dispatch only ready revisions and let BullMQ retry a failed order without replaying its peers.
   */
  async process(job: Job<WooCommerceAutoPostJob>): Promise<void> {
    const { data, name } = job;
    const { organizationId, channelId } = data;
    if (!channelId) return;
    try {
      await this.context.run(
        organizationId,
        /**
         * Recheck the current workspace, store and order on every delivery.
         */
        async () => {
          if (name === FIND_READY_JOB && !('recordId' in data)) {
            const ready = await this.channels.findReady(
              channelId,
              this.woo,
              data.selection,
            );
            await this.queue.enqueueOrders(organizationId, channelId, ready);
          } else if (
            name === POST_ORDER_JOB &&
            'recordId' in data &&
            data.recordId &&
            data.revision
          ) {
            await this.channels.postAutomatically(
              channelId,
              this.woo,
              data.recordId,
              data.revision,
            );
          }
        },
      );
    } catch {
      // Never expose provider responses, customer details or native database errors.
      const message = 'WooCommerce automatic posting failed.';
      if (job.attemptsMade + 1 >= (job.opts?.attempts ?? 1))
        this.logger.warn(message);
      throw new Error(message);
    }
  }
}
