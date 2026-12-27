import { ForbiddenException } from '@nestjs/common';
import { validateSync } from 'class-validator';
import type { ClsService } from 'nestjs-cls';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { SalesChannelsService } from '@/modules/SalesChannels/SalesChannels.service';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { WooCommercePreferencesDto } from './WooCommerce.dto';
import { WooCommerceConnector } from './WooCommerceConnector';
import type { WooCommerceSyncQueue } from './WooCommerceSyncQueue.service';
import type { WooCommerceWebhooksService } from './WooCommerceWebhooks.service';

const preferences = { channelId: 7, version: 3, stockSyncEnabled: false };
const itemsOnly = { canCreateItems: true, canCreateCustomers: false };
const customersOnly = { canCreateItems: false, canCreateCustomers: true };
const neither = { canCreateItems: false, canCreateCustomers: false };

/** Isolates the selected store's settings writes and the two independent sync queues. */
function fixture() {
  const db = {};
  const cls = { get: jest.fn().mockReturnValue(42) };
  const store = {
    id: preferences.channelId,
    version: preferences.version,
    status: 'connected',
    credentials: 'sealed',
    stockSyncVersion: null,
    productTrackingEnabled: false,
    productTrackingBy: null,
    customerTrackingEnabled: false,
    customerTrackingBy: null,
    transactionStartDate: '2024-02-29',
  } as SalesChannel;
  const channels = {
    store: jest.fn().mockResolvedValue(store),
    updateVersion: jest.fn(),
  };
  const queue = { enqueueStore: jest.fn(), enqueueStock: jest.fn() };
  const connector = new WooCommerceConnector(
    jest.fn().mockReturnValue(db),
    {
      getOrganizationId: jest.fn().mockReturnValue('shop'),
    } as unknown as TenancyContext,
    cls as unknown as ClsService,
    null,
    null,
    null,
    channels as unknown as SalesChannelsService,
    { retire: jest.fn() } as unknown as WooCommerceWebhooksService,
    queue as unknown as WooCommerceSyncQueue,
    null,
  );
  return { connector, store, channels, queue, db, cls };
}

/** Accepts legacy requests and requires an explicit boolean for either tracking choice. */
it('rejects non-boolean product and customer tracking preferences', () => {
  for (const field of ['productTrackingEnabled', 'customerTrackingEnabled']) {
    const dto = Object.assign(new WooCommercePreferencesDto(), preferences);
    expect(validateSync(dto)).toHaveLength(0);
    for (const value of [true, false, null, 'false', 1]) {
      Object.assign(dto, { [field]: value });
      expect(validateSync(dto)).toHaveLength(
        typeof value === 'boolean' ? 0 : 1,
      );
    }
  }
});

/** A tracking change must neither restart order history nor publish stock. */
it('saves product tracking independently for the selected store', async () => {
  const { connector, store, channels, queue, db, cls } = fixture();
  const enabled = { ...preferences, productTrackingEnabled: true };
  await expect(connector.savePreferences(enabled, itemsOnly)).resolves.toBe(
    store.id,
  );
  expect(channels.store).toHaveBeenCalledWith(db, 'woocommerce', store.id);
  expect(cls.get).toHaveBeenCalledWith('userId');
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    productTrackingEnabled: true,
    productTrackingBy: 42,
  });
  store.productTrackingEnabled = true;
  store.productTrackingBy = 42;
  cls.get.mockReturnValue(58);
  await connector.savePreferences(enabled, neither);
  expect(channels.updateVersion).toHaveBeenCalledTimes(1);
  store.status = 'paused';
  await connector.savePreferences(
    { ...preferences, productTrackingEnabled: false },
    neither,
  );
  expect(channels.updateVersion).toHaveBeenLastCalledWith(store, {
    productTrackingEnabled: false,
    productTrackingBy: null,
  });
  expect(queue.enqueueStore).not.toHaveBeenCalled();
  expect(queue.enqueueStock).not.toHaveBeenCalled();
});

/** Only an identified user with item creation permission can authorize future imports. */
it('refuses to enable tracking without an authorized user', async () => {
  const { connector, cls, channels } = fixture();
  const enabled = { ...preferences, productTrackingEnabled: true };
  await expect(
    connector.savePreferences(enabled, customersOnly),
  ).rejects.toBeInstanceOf(ForbiddenException);
  cls.get.mockReturnValue(undefined);
  await expect(
    connector.savePreferences(enabled, itemsOnly),
  ).rejects.toBeInstanceOf(ForbiddenException);
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** Changing customer tracking preserves product consent and leaves the sync queues alone. */
it('records the customer tracking actor only on opt-in and clears it on opt-out', async () => {
  const { connector, store, channels, queue, cls } = fixture();
  store.productTrackingEnabled = true;
  store.productTrackingBy = 12;
  const enabled = { ...preferences, customerTrackingEnabled: true };
  await connector.savePreferences(enabled, customersOnly);
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    customerTrackingEnabled: true,
    customerTrackingBy: 42,
  });
  store.customerTrackingEnabled = true;
  store.customerTrackingBy = 42;
  cls.get.mockReturnValue(58);
  await connector.savePreferences(enabled, neither);
  expect(channels.updateVersion).toHaveBeenCalledTimes(1);
  await connector.savePreferences(
    { ...preferences, customerTrackingEnabled: false },
    neither,
  );
  expect(channels.updateVersion).toHaveBeenLastCalledWith(store, {
    customerTrackingEnabled: false,
    customerTrackingBy: null,
  });
  expect(queue.enqueueStore).not.toHaveBeenCalled();
  expect(queue.enqueueStock).not.toHaveBeenCalled();
});

/** Customer creation requires its own permission and an authenticated actor. */
it('refuses unauthorized customer tracking without saving any other changes', async () => {
  const { connector, cls, channels } = fixture();
  const enabled = {
    ...preferences,
    stockSyncEnabled: true,
    customerTrackingEnabled: true,
  };
  await expect(
    connector.savePreferences(enabled, itemsOnly),
  ).rejects.toBeInstanceOf(ForbiddenException);
  cls.get.mockReturnValue(undefined);
  await expect(
    connector.savePreferences(enabled, customersOnly),
  ).rejects.toBeInstanceOf(ForbiddenException);
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** A stock-only request from an older client must retain the saved tracking choice. */
it('preserves both tracking settings when changing stock sync alone', async () => {
  const { connector, store, channels, queue } = fixture();
  store.productTrackingEnabled = true;
  store.productTrackingBy = 42;
  store.customerTrackingEnabled = true;
  store.customerTrackingBy = 12;
  await connector.savePreferences(
    { ...preferences, stockSyncEnabled: true },
    neither,
  );
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    stockSyncVersion: store.version + 1,
  });
  expect(queue.enqueueStock).toHaveBeenCalledWith('shop', store.id);
});

/** A tenant without the new column must never report a successful opt-in. */
it('requires the product tracking migration before enabling tracking', async () => {
  const { connector, store, channels } = fixture();
  delete store.productTrackingEnabled;
  await expect(
    connector.savePreferences(
      { ...preferences, productTrackingEnabled: true },
      itemsOnly,
    ),
  ).rejects.toThrow('product tracking migration');
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** Existing clients can still save preferences while the tenant migration is pending. */
it('requires the customer tracking migration only when enabling tracking', async () => {
  const { connector, store, channels } = fixture();
  delete store.customerTrackingEnabled;
  await connector.savePreferences(
    { ...preferences, customerTrackingEnabled: false },
    neither,
  );
  await expect(
    connector.savePreferences(
      { ...preferences, customerTrackingEnabled: true },
      customersOnly,
    ),
  ).rejects.toThrow('customer tracking migration');
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** Disconnecting must require fresh consent before creating items or customers on reconnection. */
it('clears both tracking settings when disconnecting the store', async () => {
  const { connector, store, channels } = fixture();
  store.productTrackingEnabled = true;
  store.productTrackingBy = 42;
  store.customerTrackingEnabled = true;
  store.customerTrackingBy = 12;
  await connector.disconnect(store);
  expect(channels.updateVersion).toHaveBeenCalledWith(
    store,
    expect.objectContaining({
      status: 'disconnected',
      productTrackingEnabled: false,
      productTrackingBy: null,
      customerTrackingEnabled: false,
      customerTrackingBy: null,
    }),
  );
});
