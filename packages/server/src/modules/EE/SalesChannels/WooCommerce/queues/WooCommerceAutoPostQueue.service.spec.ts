import type { Queue } from 'bullmq';
import {
  FIND_READY_JOB,
  POST_ORDER_JOB,
  WOOCOMMERCE_AUTO_POST_QUEUE,
  WooCommerceAutoPostQueue,
} from './WooCommerceAutoPostQueue.service';

const revision = 'a'.repeat(64);
const expectedRetries = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: true,
  removeOnFail: true,
};

/**
 * Capture the actual BullMQ payloads without starting a worker or connecting to Redis.
 */
function fixture() {
  const bull = { add: jest.fn(), addBulk: jest.fn() };
  const queue = new WooCommerceAutoPostQueue(bull as unknown as Queue);
  return { bull, queue };
}

/** Keep the existing provider binding and job names for pending checks and orders. */
it('uses the WooCommerce posting queue and job names', () => {
  const { queue } = fixture();
  expect(queue.provider).toBe('woocommerce');
  expect(queue.providerName).toBe('WooCommerce');
  expect(WOOCOMMERCE_AUTO_POST_QUEUE).toBe('woocommerce-auto-post');
  expect(FIND_READY_JOB).toBe('find-ready');
  expect(POST_ORDER_JOB).toBe('post-order');
});

/** Every trigger gets a fresh check, including a second notification for the same order. */
it('queues independent checks and limits their payloads to the selection', async () => {
  const { bull, queue } = fixture();
  const event = { orderId: '83', credentials: 'private' };
  const restored = { recordIds: [7, 9], snapshot: 'private' };
  await queue.enqueueCheck('shop', 2);
  await queue.enqueueCheck('shop', 2, event);
  await queue.enqueueCheck('shop', 2, event);
  await queue.enqueueCheck('shop', 2, restored);
  const target = { organizationId: 'shop', channelId: 2 };
  const order = { ...target, selection: { orderId: '83' } };
  expect(bull.add.mock.calls).toEqual([
    [FIND_READY_JOB, target, expectedRetries],
    [FIND_READY_JOB, order, expectedRetries],
    [FIND_READY_JOB, order, expectedRetries],
    [
      FIND_READY_JOB,
      { ...target, selection: { recordIds: [7, 9] } },
      expectedRetries,
    ],
  ]);
});

/** Retries coalesce only while the same tenant, store, order and revision are pending. */
it('isolates posting jobs and never forwards the record contents', async () => {
  const { bull, queue } = fixture();
  const record = { id: 7, revision, snapshot: 'private' };
  await queue.enqueueOrders('shop', 2, [
    record,
    { ...record, id: 8 },
    { ...record, revision: 'b'.repeat(64) },
  ]);
  await queue.enqueueOrders('shop', 3, [record]);
  await queue.enqueueOrders('other', 2, [record]);
  await queue.enqueueOrders('shop', 2, [record]);
  const jobs = bull.addBulk.mock.calls.flat(2);
  expect(jobs[0]).toEqual({
    name: POST_ORDER_JOB,
    data: { organizationId: 'shop', channelId: 2, recordId: 7, revision },
    opts: { ...expectedRetries, jobId: `post-shop-2-7-${revision}` },
  });
  expect(jobs[5]).toEqual(jobs[0]);
  const ids = jobs.map(
    /**
     * Check each dimension of the posting job identity.
     */
    (job) => job.opts.jobId,
  );
  expect(new Set(ids).size).toBe(5);
  expect(JSON.stringify(jobs)).not.toContain('private');
});

/** Limit writes for large registers and leave an empty selection alone. */
it('sends ready records in bounded batches', async () => {
  const { bull, queue } = fixture();
  const records = Array.from(
    { length: 201 },
    /**
     * Assign each order its own local register ID.
     */
    (_, index) => ({ id: index + 1, revision }),
  );
  await queue.enqueueOrders('shop', 2, []);
  await queue.enqueueOrders('shop', 2, records);
  expect(bull.addBulk).toHaveBeenCalledTimes(3);
  expect(bull.addBulk.mock.calls[0][0]).toHaveLength(100);
  expect(bull.addBulk.mock.calls[1][0]).toHaveLength(100);
  expect(bull.addBulk.mock.calls[2][0]).toMatchObject([
    { data: { recordId: 201 } },
  ]);
});

/** Let the caller handle unavailable Redis and retry failed dispatches. */
it('propagates failures to enqueue checks and individual jobs', async () => {
  const { bull, queue } = fixture();
  const error = new Error('Queue unavailable');
  bull.add.mockRejectedValueOnce(error);
  bull.addBulk.mockRejectedValueOnce(error);
  await expect(queue.enqueueCheck('shop', 2)).rejects.toBe(error);
  await expect(
    queue.enqueueOrders('shop', 2, [{ id: 7, revision }]),
  ).rejects.toBe(error);
});
