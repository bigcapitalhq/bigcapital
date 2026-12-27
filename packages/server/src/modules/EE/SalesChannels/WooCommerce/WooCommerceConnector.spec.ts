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
it('rejects non-boolean product tracking preferences', () => {
  const dto = Object.assign(new WooCommercePreferencesDto(), preferences);
  expect(validateSync(dto)).toHaveLength(0);
  for (const value of [true, false, null, 'false', 1]) {
    Object.assign(dto, { productTrackingEnabled: value });
    expect(validateSync(dto)).toHaveLength(typeof value === 'boolean' ? 0 : 1);
  }
});

/** A tracking change must neither restart order history nor publish stock. */
it('saves product tracking independently for the selected store', async () => {
  const { connector, store, channels, queue, db, cls } = fixture();
  const enabled = { ...preferences, productTrackingEnabled: true };
  await expect(connector.savePreferences(enabled, true)).resolves.toBe(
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
  await connector.savePreferences(enabled, false);
  expect(channels.updateVersion).toHaveBeenCalledTimes(1);
  store.status = 'paused';
  await connector.savePreferences(
    { ...preferences, productTrackingEnabled: false },
    false,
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
    connector.savePreferences(enabled, false),
  ).rejects.toBeInstanceOf(ForbiddenException);
  cls.get.mockReturnValue(undefined);
  await expect(connector.savePreferences(enabled, true)).rejects.toBeInstanceOf(
    ForbiddenException,
  );
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** A stock-only request from an older client must retain the saved tracking choice. */
it('preserves product tracking when changing stock sync alone', async () => {
  const { connector, store, channels, queue } = fixture();
  store.productTrackingEnabled = true;
  store.productTrackingBy = 42;
  await connector.savePreferences(
    { ...preferences, stockSyncEnabled: true },
    false,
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
      true,
    ),
  ).rejects.toThrow('product tracking migration');
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** Disconnecting must require fresh consent before creating items on reconnection. */
it('clears product tracking when disconnecting the store', async () => {
  const { connector, store, channels } = fixture();
  store.productTrackingEnabled = true;
  store.productTrackingBy = 42;
  await connector.disconnect(store);
  expect(channels.updateVersion).toHaveBeenCalledWith(
    store,
    expect.objectContaining({
      status: 'disconnected',
      productTrackingEnabled: false,
      productTrackingBy: null,
    }),
  );
});
