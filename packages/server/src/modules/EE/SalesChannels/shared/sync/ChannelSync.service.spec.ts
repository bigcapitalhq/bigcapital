import { ConflictException } from '@nestjs/common';
import type { OrderSnapshot } from '@/modules/SalesChannels/ChannelOrderPreview';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { testConnector } from '../../../../../../test/_utils/testConnector';
import { ChannelScanLimit } from './ChannelScanLimit';
import { ChannelSyncService } from './ChannelSync.service';

const now = Date.parse('2026-04-12T22:00:00Z') / 1000;

/** Exercise the shared worker with an order-only provider and a fixed tenant clock. */
function fixture() {
  jest.spyOn(Date, 'now').mockReturnValue(now * 1000);
  const connector = testConnector('test-store');
  const store = Object.assign(new SalesChannel(), {
    id: 7,
    provider: connector.provider,
    status: 'connected',
    credentials: 'opaque',
    syncCursor: now - 120,
    pendingWebhook: 'pending',
  });
  const query = {
    findOne: jest.fn().mockResolvedValue(store),
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereNotNull: jest.fn().mockResolvedValue([store, { id: 8 }]),
  };
  const channels = {
    activeStore: jest.fn().mockResolvedValue(store),
    savePreview: jest.fn(),
  };
  const tenancy = {
    getOrganizationId: jest.fn().mockReturnValue('shop'),
    getTenantMetadata: jest
      .fn()
      .mockResolvedValue({ timezone: 'Africa/Tripoli' }),
  };
  const service = new ChannelSyncService(
    jest.fn().mockReturnValue({ query: jest.fn().mockReturnValue(query) }),
    jest
      .fn()
      .mockReturnValue({ findColumn: jest.fn().mockResolvedValue(true) }),
    channels as unknown as SalesChannelsApplication,
    tenancy as unknown as TenancyContext,
  );
  return { service, connector, store, query, channels };
}

/** Restore the real clock between jobs. */
afterEach(() => {
  jest.restoreAllMocks();
});

/** A failed dispatch must be retried even when another store was successfully queued. */
it('dispatches only connected stores for this provider and propagates queue failures', async () => {
  const { service, connector, query } = fixture();
  const enqueueStore = jest.fn().mockRejectedValueOnce(new Error('offline'));
  await expect(service.dispatch(connector, { enqueueStore })).rejects.toThrow(
    'offline',
  );
  expect(query.where).toHaveBeenCalledWith({
    provider: connector.provider,
    status: 'connected',
  });
  expect(query.whereNotNull).toHaveBeenCalledWith('credentials');
  expect(enqueueStore.mock.calls).toEqual([
    ['shop', 7],
    ['shop', 8],
  ]);
});

/** An immediate import uses local midnight, includes this second and can continue in the worker. */
it('hands off an oversized manual scan after saving the first complete window', async () => {
  const { service, connector, store, channels } = fixture();
  store.transactionStartDate = '2026-04-12';
  const scan = jest.mocked(connector.orders.scanWindow);
  scan.mockRejectedValueOnce(new ChannelScanLimit());
  await expect(service.syncNow(connector, store.id)).resolves.toBe(store.id);
  expect(channels.activeStore).toHaveBeenCalledWith(
    connector.provider,
    store.id,
  );
  expect(scan).toHaveBeenNthCalledWith(1, store, {
    from: new Date('2026-04-11T22:00:00Z'),
    to: new Date('2026-04-12T22:00:01Z'),
  });
  expect(channels.savePreview).toHaveBeenCalledWith(store, [], connector, {
    cursor: now - 12 * 60 * 60,
    marker: undefined,
  });
  expect(connector.requestSync).toHaveBeenCalledWith(store.id);
});

/** Re-read the committed cursor after a split and acknowledge the marker only on catch-up. */
it('drops the overlap before splitting a busy window and resumes without a gap', async () => {
  const { service, connector, store, channels, query } = fixture();
  const next = { ...store, syncCursor: now - 60 };
  query.findOne.mockResolvedValueOnce(store).mockResolvedValueOnce(next);
  const scan = jest.mocked(connector.orders.scanWindow);
  scan
    .mockRejectedValueOnce(new ChannelScanLimit())
    .mockRejectedValueOnce(new ChannelScanLimit());
  await expect(service.sync(connector, store.id)).resolves.toBe('completed');
  expect(query.findOne).toHaveBeenCalledWith({
    id: store.id,
    provider: connector.provider,
    status: 'connected',
  });
  const from = new Date((now - 120) * 1000);
  const middle = new Date((now - 60) * 1000);
  const to = new Date(now * 1000);
  expect(scan.mock.calls).toEqual([
    [store, { from: new Date((now - 180) * 1000), to }],
    [store, { from, to }],
    [store, { from, to: middle }],
    [next, { from: middle, to }],
  ]);
  expect(channels.savePreview.mock.calls).toEqual([
    [store, [], connector, { cursor: now - 60, marker: undefined }],
    [next, [], connector, { cursor: now, marker: store.pendingWebhook }],
  ]);
});

/** Transport failures must leave the last successful cursor and marker intact for retry. */
it('propagates a failed read without saving a partial preview', async () => {
  const { service, connector, store, channels } = fixture();
  const scan = jest.mocked(connector.orders.scanWindow);
  scan.mockRejectedValueOnce(new Error('offline'));
  await expect(service.sync(connector, store.id)).rejects.toThrow('offline');
  expect(scan).toHaveBeenCalledTimes(1);
  expect(channels.savePreview).not.toHaveBeenCalled();
});

/** An accidentally misrouted store must never supply credentials to another provider. */
it('rejects a provider mismatch before contacting the source', async () => {
  const { service, connector, store } = fixture();
  store.provider = testConnector('another-store').provider;
  await expect(service.syncNow(connector, store.id)).rejects.toBeInstanceOf(
    ConflictException,
  );
  await expect(service.sync(connector, store.id)).rejects.toBeInstanceOf(
    ConflictException,
  );
  expect(connector.orders.scanWindow).not.toHaveBeenCalled();
});

/** A change belongs to the delivered order and must never advance the polling cursor. */
it('refreshes an opaque order id only for a webhook-capable connector', async () => {
  const { service, connector, store, channels } = fixture();
  store.webhookRoute = 'route';
  const change = { orderId: 'gid://test/Order/83', marker: 'delivery' };
  const order = { orderId: change.orderId } as OrderSnapshot;
  const read = jest
    .mocked(connector.orders.changedOrder)
    .mockResolvedValue(order);
  await expect(service.sync(connector, store.id, change)).resolves.toBe(
    'skipped',
  );
  expect(read).not.toHaveBeenCalled();
  const enabled = {
    ...connector,
    capabilities: { ...connector.capabilities, webhooks: true },
  };
  await expect(service.sync(enabled, store.id, change)).resolves.toBe(
    'completed',
  );
  expect(read).toHaveBeenCalledWith(store, change.orderId);
  expect(channels.savePreview).toHaveBeenCalledWith(
    store,
    [order],
    enabled,
    change,
  );
  expect(connector.orders.scanWindow).not.toHaveBeenCalled();
});

/** Recovery remains independent of the order cursor and honors each adapter's capabilities. */
it('recovers stock and posting checks for an opted-in, up-to-date store', async () => {
  const { service, connector, store } = fixture();
  store.syncCursor = now;
  store.stockSyncVersion = 1;
  store.autoPostBy = 3;
  const recovery = {
    ...connector,
    requestStockSync: jest.fn(),
    requestAutoPost: jest.fn(),
  };
  await service.sync(recovery, store.id);
  expect(recovery.requestStockSync).not.toHaveBeenCalled();
  expect(recovery.requestAutoPost).not.toHaveBeenCalled();
  await service.sync(
    {
      ...recovery,
      capabilities: {
        ...connector.capabilities,
        stockSync: true,
        automaticPosting: true,
      },
      stock: { sync: jest.fn() },
    },
    store.id,
  );
  expect(recovery.requestStockSync).toHaveBeenCalledWith(store.id);
  expect(recovery.requestAutoPost).toHaveBeenCalledWith(store.id);
  expect(connector.orders.scanWindow).not.toHaveBeenCalled();
});
