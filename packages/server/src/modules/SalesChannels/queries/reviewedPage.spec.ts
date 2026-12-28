import type { ChannelRecordDto } from '../SalesChannel.dto';
import { reviewedPage } from './reviewedPage';

/** Place orders that need review on opposite sides of the 250-order batch boundary. */
function register() {
  const orders = Array.from(
    { length: 252 },
    /** Model the default newest-first ordering of the saved preview. */
    (_, index): ChannelRecordDto => ({
      id: 252 - index,
      orderId: String(252 - index),
      number: String(252 - index),
      sourceStatus: 'completed',
      status: 'ready',
      date: '2026-12-01',
      currency: 'USD',
      total: 10,
      tax: 0,
      refundTotal: 0,
      method: 'cod',
      transactionId: '',
      revision: 'test',
      issues: [],
      lines: [],
    }),
  );
  orders[0].status = 'review';
  orders[250].status = 'posted';
  orders[250].issues = ['The linked payment has changed.'];
  orders[251].status = 'waiting';

  /** Return the requested window as the database would. */
  async function load(offset: number, limit: number) {
    return orders.slice(offset, offset + limit);
  }
  return { orders, load };
}

/** Count posted exceptions even when the first matching page is already full. */
async function filterAcrossBatches() {
  const { orders, load } = register();
  const result = await reviewedPage(
    { status: 'review', search: 'CASH ON DELIVERY', page: 2, pageSize: 1 },
    load,
  );
  expect(result.pagination).toEqual({ page: 2, pageSize: 1, total: 2 });
  expect(result.data).toEqual([orders[250]]);
}

/** Sort all matching statuses before taking a page and keep ties newest first. */
async function sortAcrossBatches() {
  const { orders, load } = register();
  const result = await reviewedPage(
    { sortBy: 'status', page: 1, pageSize: 5 },
    load,
  );
  expect(result.pagination.total).toBe(orders.length);
  expect(result.data).toEqual([
    orders[251],
    orders[0],
    orders[250],
    orders[1],
    orders[2],
  ]);
  const last = await reviewedPage(
    { sortBy: 'status', sortOrder: 'desc', page: 84, pageSize: 3 },
    load,
  );
  expect(last.data).toEqual([orders[250], orders[0], orders[251]]);
}

it('counts and pages reviewed orders across batches', filterAcrossBatches);
it('sorts by status across batch boundaries', sortAcrossBatches);
