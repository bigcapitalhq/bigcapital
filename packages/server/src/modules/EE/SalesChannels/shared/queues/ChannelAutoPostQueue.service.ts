import type { Queue } from 'bullmq';
import type { ChannelAutoPostSelection } from '@/modules/SalesChannels/ChannelConnector';
import type { SalesChannelProvider } from '@/modules/SalesChannels/ChannelIdentifiers';
import { retryOptions } from './ChannelSyncQueue.service';

export const FIND_READY_JOB = 'find-ready';
export const POST_ORDER_JOB = 'post-order';
const batchSize = 100;

export type ChannelAutoPostJob = {
  organizationId: string;
  channelId: number;
} & (
  | { selection?: ChannelAutoPostSelection }
  | { recordId: number; revision: string }
);

export class ChannelAutoPostQueue {
  /**
   * Keep automatic posting independent of the store's order and stock sync workers.
   */
  constructor(
    private readonly queue: Queue<ChannelAutoPostJob>,
    readonly provider: SalesChannelProvider,
    readonly providerName: string,
  ) {}

  /**
   * Schedule every check so an active scan cannot hide a newly eligible order.
   */
  async enqueueCheck(
    organizationId: string,
    channelId: number,
    selection?: ChannelAutoPostSelection,
  ): Promise<void> {
    const data: ChannelAutoPostJob = { organizationId, channelId };
    if (selection)
      data.selection =
        'orderId' in selection
          ? { orderId: selection.orderId }
          : { recordIds: selection.recordIds };
    await this.queue.add(FIND_READY_JOB, data, retryOptions);
  }

  /**
   * Give each order revision its own retry budget and bound the size of each Redis write.
   */
  async enqueueOrders(
    organizationId: string,
    channelId: number,
    records: { id: number; revision: string }[],
  ): Promise<void> {
    for (let start = 0; start < records.length; start += batchSize) {
      await this.queue.addBulk(
        records.slice(start, start + batchSize).map(
          /**
           * Carry only the identifiers needed to revalidate this order in its workspace.
           */
          ({ id, revision }) => ({
            name: POST_ORDER_JOB,
            data: { organizationId, channelId, recordId: id, revision },
            opts: {
              ...retryOptions,
              jobId: `post-${organizationId}-${channelId}-${id}-${revision}`,
            },
          }),
        ),
      );
    }
  }
}
