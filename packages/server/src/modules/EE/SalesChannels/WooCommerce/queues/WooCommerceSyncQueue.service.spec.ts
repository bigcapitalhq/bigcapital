import type { Queue } from 'bullmq';
import { channelProviderId } from '@/modules/SalesChannels/ChannelIdentifiers';
import { ChannelSyncQueue } from '../../shared/queues/ChannelSyncQueue.service';
import {
  WOOCOMMERCE_SYNC_QUEUE,
  WooCommerceSyncQueue,
} from './WooCommerceSyncQueue.service';

const expectedRetries = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: true,
  removeOnFail: true,
};

/** Keep the scheduler local to the queue whose worker is enabled. */
it('schedules scans only on the enabled provider queue', async () => {
  const woo = { upsertJobScheduler: jest.fn() };
  const other = { upsertJobScheduler: jest.fn() };
  const disabled = new WooCommerceSyncQueue(woo as unknown as Queue);
  const enabled = new ChannelSyncQueue(
    other as unknown as Queue,
    channelProviderId('other'),
    'Other',
    true,
  );
  await disabled.onApplicationBootstrap();
  await enabled.onApplicationBootstrap();
  expect(woo.upsertJobScheduler).not.toHaveBeenCalled();
  expect(other.upsertJobScheduler).toHaveBeenCalledWith(
    'scan',
    { pattern: '*/15 * * * *', tz: 'UTC' },
    { name: 'scan', opts: expectedRetries },
  );
});

/** Preserve identifiers used by previously queued work and exclude additional webhook fields. */
it('keeps WooCommerce sync job names, payloads and retry identities', async () => {
  const bull = { add: jest.fn() };
  const queue = new WooCommerceSyncQueue(bull as unknown as Queue);
  expect(queue.provider).toBe('woocommerce');
  expect(queue.providerName).toBe('WooCommerce');
  expect(WOOCOMMERCE_SYNC_QUEUE).toBe('woocommerce-sync');

  const store = { organizationId: 'shop', channelId: 2 };
  const change = { orderId: '83', marker: 'a'.repeat(64) };
  const event = { ...change, credentials: 'private' };
  await queue.enqueueTenant('shop');
  await queue.enqueueStore('shop', 2);
  await queue.enqueueStore('shop', 2, event);
  await queue.enqueueStock('shop', 2);

  expect(bull.add.mock.calls).toEqual([
    [
      'dispatch',
      { organizationId: 'shop' },
      { ...expectedRetries, jobId: 'dispatch-shop' },
    ],
    ['sync', store, { ...expectedRetries, jobId: 'scan-shop-2' }],
    [
      'sync',
      { ...store, change },
      { ...expectedRetries, jobId: `order-shop-2-${change.marker}` },
    ],
    ['stock', store, { ...expectedRetries, jobId: 'stock-shop-2' }],
  ]);
});
