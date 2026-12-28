import type { Knex } from 'knex';
import { Features } from '@/common/types/Features';
import { ImportAls } from '@/modules/Import/ImportALS';
import type { InventoryTransaction } from '@/modules/InventoryCost/models/InventoryTransaction';
import type { Item } from '@/modules/Items/models/Item';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { testConnector } from '../../../../../../test/_utils/testConnector';
import { ChannelConnectorRegistry } from '../../ChannelConnectorRegistry';
import { ChannelStockSubscriber } from './ChannelStock.subscriber';

/** Represents the model bound to the workspace that started the transaction. */
class ShopSalesChannel extends SalesChannel {}

/** Release the model spy before exercising another transaction. */
afterEach(function restoreSalesChannel() {
  jest.restoreAllMocks();
});

/** Give each stock-enabled connector its own queue. */
function stockRegistration(provider: string, requestStockSync: jest.Mock) {
  const connector = testConnector(provider);
  return {
    feature: Features.WORKSPACES,
    connector: {
      ...connector,
      capabilities: { ...connector.capabilities, stockSync: true },
      stock: { createPublisher: jest.fn() },
      requestStockSync,
    },
  };
}

/**
 * Simulates the commit boundary without starting a worker or connecting to Redis.
 */
function fixture() {
  const enqueueStock = jest.fn();
  const secondStock = jest.fn();
  const getOrganizationId = jest.fn().mockReturnValue('shop');
  const registry = new ChannelConnectorRegistry([
    stockRegistration('first', enqueueStock),
    stockRegistration('second', secondStock),
    { feature: Features.WORKSPACES, connector: testConnector('orders-only') },
  ]);
  const eligible = jest.fn().mockResolvedValue([{ id: 1, provider: 'first' }]);
  const query = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
    whereNotNull: jest.fn().mockImplementation(
      /**
       * Resolve the selected connections after checking for credentials.
       */
      (column: string) => (column === 'credentials' ? query : eligible()),
    ),
  };
  const salesChannelModel = jest.fn().mockReturnValue(ShopSalesChannel);
  jest
    .spyOn(ShopSalesChannel, 'query')
    .mockReturnValue(query as unknown as ReturnType<typeof SalesChannel.query>);
  const imports = new ImportAls();
  const subscriber = new ChannelStockSubscriber(
    salesChannelModel,
    {
      getOrganizationId,
    } as unknown as TenancyContext,
    imports,
    registry,
  );
  const movement = {
    itemId: 7,
    direction: 'IN',
    quantity: 2,
  } as InventoryTransaction;
  return {
    subscriber,
    imports,
    enqueueStock,
    secondStock,
    getOrganizationId,
    query,
    eligible,
    movement,
    salesChannelModel,
  };
}

/**
 * Waits for the transaction hook to finish its asynchronous work.
 */
function flush() {
  return new Promise<void>(
    /**
     * Let all already scheduled promise callbacks finish.
     */
    (resolve) => setImmediate(resolve),
  );
}

/** Checks that an edit never publishes the interim reversal. */
it('checks preferences once after commit and skips a disabled store', async () => {
  const { subscriber, movement, enqueueStock, eligible, salesChannelModel } =
    fixture();
  eligible.mockResolvedValueOnce([
    { id: 1, provider: 'first' },
    { id: 2, provider: 'first' },
  ]);
  const trx = {
    executionPromise: Promise.resolve(),
  } as unknown as Knex.Transaction;
  subscriber.onMovement({
    oldInventoryTransactions: [movement],
    transactionType: 'Bill',
    transactionId: 1,
    trx,
  });
  subscriber.onMovement({ inventoryTransactions: [movement], trx });
  expect(salesChannelModel).toHaveBeenCalledTimes(1);
  expect(eligible).not.toHaveBeenCalled();
  await flush();
  expect(salesChannelModel).toHaveBeenCalledTimes(1);
  expect(ShopSalesChannel.query).toHaveBeenCalledWith();
  expect(eligible).toHaveBeenCalledTimes(1);
  expect(enqueueStock).toHaveBeenCalledWith(1, 'shop');
  expect(enqueueStock).toHaveBeenCalledWith(2, 'shop');
  eligible.mockResolvedValue([]);
  subscriber.onMovement({ inventoryTransactions: [movement], trx: undefined });
  await flush();
  expect(eligible).toHaveBeenCalledTimes(2);
  expect(enqueueStock).toHaveBeenCalledTimes(2);
});

/** Keep the committing workspace and each store's provider independent of the current context. */
it('routes committed inventory changes only to stock-enabled providers', async () => {
  const {
    subscriber,
    movement,
    query,
    eligible,
    getOrganizationId,
    enqueueStock,
    secondStock,
  } = fixture();
  eligible.mockResolvedValueOnce([
    { id: 1, provider: 'first' },
    { id: 3, provider: 'second' },
  ]);
  const trx = {
    executionPromise: Promise.resolve(),
  } as unknown as Knex.Transaction;
  subscriber.onMovement({ inventoryTransactions: [movement], trx });
  getOrganizationId.mockReturnValue('unrelated');
  await flush();
  expect(query.where).toHaveBeenCalledWith({ status: 'connected' });
  expect(query.whereIn).toHaveBeenCalledWith('provider', ['first', 'second']);
  expect(query.whereNotNull).toHaveBeenCalledWith('credentials');
  expect(query.whereNotNull).toHaveBeenCalledWith('stockSyncVersion');
  expect(enqueueStock.mock.calls).toEqual([[1, 'shop']]);
  expect(secondStock.mock.calls).toEqual([[3, 'shop']]);
});

/** Prevents a failed document, trial import or warehouse transfer from triggering a stock check. */
it('ignores rollbacks, previews and zero-net inventory events', async () => {
  const { subscriber, movement, imports, eligible } = fixture();
  const trx = {
    executionPromise: Promise.reject(new Error('rolled back')),
  } as unknown as Knex.Transaction;
  subscriber.onMovement({ inventoryTransactions: [movement], trx });
  imports.runPreview(
    /**
     * Preview imports intentionally roll back with no error.
     */
    () =>
      subscriber.onMovement({
        inventoryTransactions: [movement],
        trx: undefined,
      }),
  );
  const outbound = { ...movement, direction: 'OUT' } as InventoryTransaction;
  subscriber.onMovement({
    inventoryTransactions: [movement, outbound],
    trx: undefined,
  });
  await flush();
  expect(eligible).not.toHaveBeenCalled();
});

/** Name-only inventory can start matching when created or renamed. */
it('checks uncoded inventory on creation and rename but skips unrelated edits', async () => {
  const { subscriber, enqueueStock } = fixture();
  const item = {
    id: 7,
    name: 'Blue shirt',
    code: null,
    type: 'inventory',
    active: true,
    sellable: true,
  } as Item;
  const event = { item, itemId: item.id, trx: undefined };
  subscriber.onItem(event);
  subscriber.onItem({ ...event, oldItem: { ...item, name: 'Shirt' } as Item });
  subscriber.onItem({ ...event, oldItem: { ...item, sellPrice: 6 } as Item });
  await flush();
  expect(enqueueStock).toHaveBeenCalledTimes(2);
});
