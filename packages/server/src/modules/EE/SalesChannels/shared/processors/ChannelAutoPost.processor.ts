import { Injectable, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import {
  FIND_READY_JOB,
  POST_ORDER_JOB,
  type ChannelAutoPostQueue,
  type ChannelAutoPostJob,
} from '../queues/ChannelAutoPostQueue.service';
import { ChannelJobContext } from './ChannelJobContext.service';

@Injectable()
export class ChannelAutoPostProcessor {
  private readonly logger = new Logger(ChannelAutoPostProcessor.name);

  /**
   * Keep order discovery and individual posting attempts independent of sync workers.
   */
  constructor(
    private readonly context: ChannelJobContext,
    private readonly channels: SalesChannelsApplication,
  ) {}

  /**
   * Dispatch only ready revisions and let BullMQ retry a failed order without replaying its peers.
   */
  async process(
    queue: ChannelAutoPostQueue,
    job: Job<ChannelAutoPostJob>,
  ): Promise<void> {
    const { data, name } = job;
    const { organizationId, channelId } = data;
    if (!channelId) return;
    try {
      await this.context.run(
        queue.provider,
        organizationId,
        /**
         * Recheck the current workspace, store and order on every delivery.
         */
        async (connector) => {
          if (!connector.capabilities.automaticPosting) return;
          if (name === FIND_READY_JOB && !('recordId' in data)) {
            const ready = await this.channels.findReady(
              channelId,
              connector,
              data.selection,
            );
            await queue.enqueueOrders(organizationId, channelId, ready);
          } else if (
            name === POST_ORDER_JOB &&
            'recordId' in data &&
            data.recordId &&
            data.revision
          ) {
            await this.channels.postAutomatically(
              channelId,
              connector,
              data.recordId,
              data.revision,
            );
          }
        },
      );
    } catch {
      // Never expose provider responses, customer details or native database errors.
      const message = `${queue.providerName} automatic posting failed.`;
      if (job.attemptsMade + 1 >= (job.opts?.attempts ?? 1))
        this.logger.warn(message);
      throw new Error(message);
    }
  }
}
