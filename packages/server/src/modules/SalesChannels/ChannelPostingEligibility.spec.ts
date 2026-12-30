import { Ability } from '@casl/ability';
import { testConnector } from '../../../test/_utils/testConnector';
import type { ChannelContext, OrderSnapshot } from './ChannelOrderPreview';
import { ApplyChannelRecordActionService } from './commands/ApplyChannelRecordAction.service';
import { PostChannelOrderAutomaticallyService } from './commands/PostChannelOrderAutomatically.service';
import { SalesChannel } from './models/SalesChannel';
import { SalesChannelRecord } from './models/SalesChannelRecord';
import { ProjectChannelRecordsService } from './queries/ProjectChannelRecords.service';

/** Review a sale and simulate the provider's response when its posting is approved. */
async function reviewSale(
  sourceStatus: string,
  {
    freshStatus = sourceStatus,
    method = 'card',
    transactionId = 'payment-1',
    issues = [],
  } = {},
) {
  const adapter = testConnector('test-store');
  const connector = {
    ...adapter,
    capabilities: { ...adapter.capabilities, automaticPosting: true },
    requestAutoPost: jest.fn(),
    invoiceReference: jest.fn().mockReturnValue('Test #1'),
    transactionClaim: jest.fn().mockReturnValue('claim'),
    /** This provider uses a distinct source status to identify unpaid orders. */
    isWaiting: (status: string) => status === 'awaiting-collection',
  };
  const order: OrderSnapshot = {
    orderId: '1',
    number: '1',
    date: '2026-01-01',
    sourceStatus,
    sourceHash: 'source',
    financialHash: 'financial',
    currency: 'USD',
    timezone: 'UTC',
    total: 10,
    refundTotal: 0,
    tax: 0,
    taxRates: {},
    method,
    transactionId,
    outsideWindow: false,
    issues,
    lines: [
      { kind: 'product', description: 'Book', quantity: 1, amount: 10, tax: 0 },
    ],
  };
  jest.mocked(connector.orders.changedOrder).mockResolvedValue({
    ...order,
    sourceStatus: freshStatus,
  });
  const context: ChannelContext = {
    rules: connector.rules,
    currency: order.currency,
    timezone: order.timezone,
    mappingIssues: [],
    rates: new Map(),
    mappings: {
      version: 1,
      customerId: 1,
      salesAccountId: 2,
      shippingAccountId: 3,
      feeAccountId: 4,
      gateways: [{ method: order.method, clearingAccountId: 5 }],
      taxes: [],
      confirmNonInventory: true,
    },
  };
  const store = Object.assign(new SalesChannel(), {
    id: 1,
    version: 1,
    provider: connector.provider,
    previewId: 'preview',
    autoPostBy: 7,
  });
  const row = Object.assign(new SalesChannelRecord(), {
    id: 3,
    channelId: store.id,
    orderId: order.orderId,
    snapshot: JSON.stringify(order),
  });
  const query = {
    where: jest.fn().mockReturnThis(),
    forUpdate: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue(row),
    findOne: jest.fn().mockResolvedValue(row),
    whereIn: jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue([]),
    }),
    select: jest.fn().mockReturnValue({
      where: jest.fn().mockReturnThis(),
      whereNot: jest.fn().mockReturnThis(),
      first: jest.fn(),
    }),
  };
  const records = jest.fn().mockReturnValue({
    query: jest.fn().mockReturnValue(query),
    transactionIdExpression: jest.fn(),
    /** Execute the real approval callback with an isolated transaction. */
    transaction: (run: (trx: object) => Promise<void>) => run({}),
  });
  const posting = {
    findDuplicateReferences: jest.fn().mockResolvedValue(new Set()),
    post: jest.fn(),
  };
  const projection = new ProjectChannelRecordsService(
    records,
    posting as never,
    null,
    null,
  );
  const [record] = await projection.projectRecords(store, connector, context, [
    row,
  ]);

  const ability = new Ability([{ action: 'manage', subject: 'all' }]);
  const mappings = {
    resolve: jest.fn().mockResolvedValue(context),
    organizationSettings: jest.fn().mockResolvedValue(context),
  };
  const actions = new ApplyChannelRecordActionService(
    records,
    null,
    null,
    { activeStore: jest.fn().mockResolvedValue(store) } as never,
    mappings as never,
    posting as never,
    null,
    null,
    null,
    null,
  );
  const worker = new PostChannelOrderAutomaticallyService(
    records,
    { autoPostStore: jest.fn().mockResolvedValue(store) } as never,
    mappings as never,
    {
      /** Simulate an authorized job that was queued before eligibility was checked. */
      runAs: (_actor, _allowed, run) => run(ability),
    } as never,
    actions,
  );
  const { revision } = record;
  return {
    record,
    post: posting.post,
    references: posting.findDuplicateReferences,
    forUpdate: query.forUpdate,
    /** Confirm the exact revision that was shown to the operator. */
    approve: () =>
      actions.act(
        row.id,
        { action: 'post', channelId: store.id, confirmed: true, revision },
        connector,
        ability,
      ),
    /** Deliver a posting job for that same revision. */
    autoPost: () =>
      worker.postAutomatically(store.id, connector, row.id, revision),
  };
}

/** Waiting is a provider decision independent of the order's accounting issues. */
it('blocks manual and queued approvals of an issue-free waiting order', async () => {
  const sale = await reviewSale('awaiting-collection');
  expect(sale.record).toMatchObject({ status: 'waiting', issues: [] });
  await expect(sale.approve()).rejects.toThrow(
    'Waiting for payment confirmation.',
  );
  await expect(sale.autoPost()).rejects.toThrow(
    'Waiting for payment confirmation.',
  );
  expect(sale.forUpdate).toHaveBeenCalledTimes(2);
  expect(sale.post).not.toHaveBeenCalled();
});

/** A fresh status change must invalidate a review even if the provider reused its source hash. */
it('blocks approval when the source returns to waiting after review', async () => {
  const sale = await reviewSale('collected', {
    freshStatus: 'awaiting-collection',
  });
  expect(sale.record).toMatchObject({ status: 'ready', issues: [] });
  await expect(sale.approve()).rejects.toThrow(
    'The order is excluded or has changed.',
  );
  expect(sale.post).not.toHaveBeenCalled();
});

/** A mapped but unsupported payment cannot bypass manual review through a queued job. */
it('blocks an unclassified gateway even with an account and a reference', async () => {
  const sale = await reviewSale('collected', { method: 'unclassified' });
  expect(sale.record.status).toBe('review');
  await expect(sale.approve()).rejects.toThrow('manual review');
  await expect(sale.autoPost()).rejects.toThrow('manual review');
  expect(sale.post).not.toHaveBeenCalled();
});

/** A missing receipt is valid only when the connector defines a cash collection reference. */
it('uses the connector cash reference and blocks card payments without a receipt', async () => {
  const cash = await reviewSale('collected', {
    method: 'collect',
    transactionId: '',
  });
  expect(cash.record.status).toBe('ready');
  expect(cash.references).toHaveBeenCalledWith(['Test #1', 'Test #1 CASH']);
  const card = await reviewSale('collected', { transactionId: '' });
  expect(card.record.status).toBe('review');
  await expect(card.approve()).rejects.toThrow('payment reference');
  expect(card.post).not.toHaveBeenCalled();
});

/** A single gateway mapping cannot authorize a split payment flagged by the order source. */
it('keeps orders with multiple payments in manual review', async () => {
  const issues = ['Multiple payments require manual review.'];
  const sale = await reviewSale('collected', { issues });
  expect(sale.record).toMatchObject({ status: 'review', issues });
  await expect(sale.approve()).rejects.toThrow(issues[0]);
  await expect(sale.autoPost()).rejects.toThrow(issues[0]);
  expect(sale.post).not.toHaveBeenCalled();
});
