import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  ChannelAutoPostQueue,
  type ChannelAutoPostJob,
} from '../../shared/queues/ChannelAutoPostQueue.service';
import { wooCommerceProvider, wooCommerceRules } from '../WooCommerceRules';

export {
  FIND_READY_JOB,
  POST_ORDER_JOB,
  type ChannelAutoPostJob as WooCommerceAutoPostJob,
} from '../../shared/queues/ChannelAutoPostQueue.service';

export const WOOCOMMERCE_AUTO_POST_QUEUE = 'woocommerce-auto-post';

@Injectable()
export class WooCommerceAutoPostQueue extends ChannelAutoPostQueue {
  /** Bind posting jobs to the existing WooCommerce queue. */
  constructor(
    @InjectQueue(WOOCOMMERCE_AUTO_POST_QUEUE) queue: Queue<ChannelAutoPostJob>,
  ) {
    super(queue, wooCommerceProvider.id, wooCommerceRules.name);
  }
}
