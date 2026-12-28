import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { validateSync } from 'class-validator';
import type { ClsService } from 'nestjs-cls';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { ChannelConnectionService } from '../shared/connections/ChannelConnection.service';
import { ChannelConnectionValidator } from '../shared/connections/ChannelConnectionValidator';
import { ChannelPreferencesService } from '../shared/preferences/ChannelPreferences.service';
import { WooCommercePreferencesDto } from './dtos/WooCommerce.dto';
import { WooCommerceOrderSource } from './orders/WooCommerceOrderSource';
import { WooCommerceProductSource } from './orders/WooCommerceProductSource';
import { WooCommerceConnector } from './WooCommerceConnector';
import type { WooCommerceAutoPostQueue } from './queues/WooCommerceAutoPostQueue.service';
import type { WooCommerceSyncQueue } from './queues/WooCommerceSyncQueue.service';
import type { WooCommerceWebhooksService } from './services/WooCommerceWebhooks.service';

const preferences = { channelId: 7, version: 3, stockSyncEnabled: false };
const itemsOnly = {
  canPost: false,
  canCreateItems: true,
  canCreateCustomers: false,
};
const customersOnly = {
  canPost: false,
  canCreateItems: false,
  canCreateCustomers: true,
};
const neither = {
  canPost: false,
  canCreateItems: false,
  canCreateCustomers: false,
};

/**
 * Isolates the selected store's settings writes and independent sync and posting queues.
 */
function fixture() {
  const cls = { get: jest.fn().mockReturnValue(42) };
  const store = {
    provider: 'woocommerce',
    id: preferences.channelId,
    version: preferences.version,
    status: 'connected',
    credentials: 'sealed',
    stockSyncVersion: null,
    autoPostBy: null,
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
  const autoPostQueue = { enqueueCheck: jest.fn() };
  const application = channels as unknown as SalesChannelsApplication;
  const tenancy = {
    getOrganizationId: jest.fn().mockReturnValue('shop'),
  } as unknown as TenancyContext;
  const connector = new WooCommerceConnector(
    new WooCommerceOrderSource(null, null, null),
    new WooCommerceProductSource(jest.fn(), null, null, null),
    null,
    tenancy,
    cls as unknown as ClsService,
    null,
    null,
    null,
    new ChannelConnectionService(jest.fn(), application, tenancy, null),
    new ChannelConnectionValidator(jest.fn(), application),
    { retire: jest.fn() } as unknown as WooCommerceWebhooksService,
    queue as unknown as WooCommerceSyncQueue,
    autoPostQueue as unknown as WooCommerceAutoPostQueue,
  );
  const service = new ChannelPreferencesService(
    application,
    tenancy,
    cls as unknown as ClsService,
  );
  return { connector, service, store, channels, queue, autoPostQueue, cls };
}

/** Reconnecting a store must preserve existing payment claims for both types of receipt. */
it('keeps the original WooCommerce transaction claims', () => {
  const { connector } = fixture();
  expect(connector.transactionClaim('ch_verified')).toBe(
    'd7a3e8446ddd7679fe3a1c5574b9ffa31835f5e361969dcb8ade133c415a53e5',
  );
  expect(connector.transactionClaim('WooCommerce 1 #123 COD')).toBe(
    '9fe1135de8f4c6b97e265b8f29202eda97fd1b1b0d081d638dc02072a260fe5b',
  );
});

/** No direct connector operation can consume a store owned by a different provider. */
it('refuses foreign stores before source reads or disconnects', async () => {
  const { connector, store, channels } = fixture();
  Object.assign(store, { provider: 'test-store' });
  await expect(
    connector.orders.scan(store, {
      fromDate: '2026-03-01',
      toDate: '2026-03-02',
    }),
  ).rejects.toBeInstanceOf(ConflictException);
  await expect(
    connector.orders.changedOrder(store, '1'),
  ).rejects.toBeInstanceOf(ConflictException);
  await expect(connector.products.load(store, [])).rejects.toBeInstanceOf(
    ConflictException,
  );
  await expect(connector.disconnect(store)).rejects.toBeInstanceOf(
    ConflictException,
  );
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

it.each([
  ['automaticPosting', 'autoPostEnabled'],
  ['productTracking', 'productTrackingEnabled'],
  ['customerTracking', 'customerTrackingEnabled'],
  ['stockSync', 'stockSyncEnabled'],
] as const)(
  'rejects the %s opt-in before saving or scheduling work',
  /** Apply the same checks for fully authorized users and allow explicit opt-outs. */
  async (capability, setting) => {
    const { connector, service, channels, queue, autoPostQueue } = fixture();
    jest.replaceProperty(connector, 'capabilities', {
      ...connector.capabilities,
      [capability]: false,
    });
    const allowed = {
      canPost: true,
      canCreateItems: true,
      canCreateCustomers: true,
    };
    await expect(
      service.savePreferences(
        connector,
        { ...preferences, [setting]: true },
        allowed,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.savePreferences(
        connector,
        { ...preferences, [setting]: false },
        allowed,
      ),
    ).resolves.toBe(preferences.channelId);
    expect(channels.updateVersion).not.toHaveBeenCalled();
    expect(queue.enqueueStock).not.toHaveBeenCalled();
    expect(queue.enqueueStore).not.toHaveBeenCalled();
    expect(autoPostQueue.enqueueCheck).not.toHaveBeenCalled();
  },
);

/** Accepts legacy requests and requires an explicit boolean for each opt-in. */
it('rejects non-boolean posting and tracking preferences', () => {
  for (const field of [
    'autoPostEnabled',
    'productTrackingEnabled',
    'customerTrackingEnabled',
  ]) {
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

/** Only a posting user can opt in, and changing other preferences cannot transfer authorization. */
it('preserves the posting actor until explicit opt-out', async () => {
  const { connector, service, store, channels, queue, autoPostQueue, cls } =
    fixture();
  const allowed = { ...neither, canPost: true };
  const enabled = { ...preferences, autoPostEnabled: true };
  await expect(
    service.savePreferences(connector, enabled, neither),
  ).rejects.toBeInstanceOf(ForbiddenException);
  cls.get.mockReturnValue(undefined);
  await expect(
    service.savePreferences(connector, enabled, allowed),
  ).rejects.toBeInstanceOf(ForbiddenException);
  expect(channels.updateVersion).not.toHaveBeenCalled();

  cls.get.mockReturnValue(42);
  await service.savePreferences(connector, enabled, allowed);
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    autoPostBy: 42,
  });
  expect(autoPostQueue.enqueueCheck).toHaveBeenCalledWith(
    'shop',
    store.id,
    undefined,
  );
  store.autoPostBy = 42;
  cls.get.mockReturnValue(58);
  await service.savePreferences(connector, enabled, neither);
  await service.savePreferences(connector, preferences, neither);
  expect(channels.updateVersion).toHaveBeenCalledTimes(1);
  await service.savePreferences(
    connector,
    { ...preferences, autoPostEnabled: false },
    neither,
  );
  expect(channels.updateVersion).toHaveBeenLastCalledWith(store, {
    autoPostBy: null,
  });
  expect(autoPostQueue.enqueueCheck).toHaveBeenCalledTimes(1);
  expect(queue.enqueueStore).not.toHaveBeenCalled();
  expect(queue.enqueueStock).not.toHaveBeenCalled();
});

/** A settings change supersedes queued revisions and survives a temporary queue outage. */
it('requests fresh posting checks without undoing committed preferences when Redis fails', async () => {
  const { connector, service, store, channels, autoPostQueue } = fixture();
  store.autoPostBy = 42;
  autoPostQueue.enqueueCheck.mockRejectedValueOnce(
    new Error('Queue unavailable'),
  );
  await expect(
    service.savePreferences(
      connector,
      { ...preferences, customerTrackingEnabled: true },
      customersOnly,
    ),
  ).resolves.toBe(store.id);
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    customerTrackingEnabled: true,
    customerTrackingBy: 42,
  });
  expect(autoPostQueue.enqueueCheck).toHaveBeenCalledWith(
    'shop',
    store.id,
    undefined,
  );
});

/** Paused stores can opt in without issuing any documents until they resume. */
it('requires the migration to opt in and defers posting while paused', async () => {
  const { connector, service, store, channels, autoPostQueue } = fixture();
  const allowed = { ...neither, canPost: true };
  const enabled = { ...preferences, autoPostEnabled: true };
  delete store.autoPostBy;
  await service.savePreferences(
    connector,
    { ...preferences, autoPostEnabled: false },
    neither,
  );
  await expect(
    service.savePreferences(connector, enabled, allowed),
  ).rejects.toThrow('automatic posting migration');
  expect(channels.updateVersion).not.toHaveBeenCalled();
  store.autoPostBy = null;
  store.status = 'paused';
  await service.savePreferences(connector, enabled, allowed);
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    autoPostBy: 42,
  });
  expect(autoPostQueue.enqueueCheck).not.toHaveBeenCalled();
});

/** A tracking change must neither restart order history nor publish stock. */
it('saves product tracking independently for the selected store', async () => {
  const { connector, service, store, channels, queue, cls } = fixture();
  const enabled = { ...preferences, productTrackingEnabled: true };
  await expect(
    service.savePreferences(connector, enabled, itemsOnly),
  ).resolves.toBe(store.id);
  expect(channels.store).toHaveBeenCalledWith('woocommerce', store.id);
  expect(cls.get).toHaveBeenCalledWith('userId');
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    productTrackingEnabled: true,
    productTrackingBy: 42,
  });
  store.productTrackingEnabled = true;
  store.productTrackingBy = 42;
  cls.get.mockReturnValue(58);
  await service.savePreferences(connector, enabled, neither);
  expect(channels.updateVersion).toHaveBeenCalledTimes(1);
  store.status = 'paused';
  await service.savePreferences(
    connector,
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
  const { connector, service, cls, channels } = fixture();
  const enabled = { ...preferences, productTrackingEnabled: true };
  await expect(
    service.savePreferences(connector, enabled, customersOnly),
  ).rejects.toBeInstanceOf(ForbiddenException);
  cls.get.mockReturnValue(undefined);
  await expect(
    service.savePreferences(connector, enabled, itemsOnly),
  ).rejects.toBeInstanceOf(ForbiddenException);
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** Changing customer tracking preserves product consent and leaves the sync queues alone. */
it('records the customer tracking actor only on opt-in and clears it on opt-out', async () => {
  const { connector, service, store, channels, queue, cls } = fixture();
  store.productTrackingEnabled = true;
  store.productTrackingBy = 12;
  const enabled = { ...preferences, customerTrackingEnabled: true };
  await service.savePreferences(connector, enabled, customersOnly);
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    customerTrackingEnabled: true,
    customerTrackingBy: 42,
  });
  store.customerTrackingEnabled = true;
  store.customerTrackingBy = 42;
  cls.get.mockReturnValue(58);
  await service.savePreferences(connector, enabled, neither);
  expect(channels.updateVersion).toHaveBeenCalledTimes(1);
  await service.savePreferences(
    connector,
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
  const { connector, service, cls, channels } = fixture();
  const enabled = {
    ...preferences,
    stockSyncEnabled: true,
    customerTrackingEnabled: true,
  };
  await expect(
    service.savePreferences(connector, enabled, itemsOnly),
  ).rejects.toBeInstanceOf(ForbiddenException);
  cls.get.mockReturnValue(undefined);
  await expect(
    service.savePreferences(connector, enabled, customersOnly),
  ).rejects.toBeInstanceOf(ForbiddenException);
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** A stock-only request from an older client must retain the saved tracking choice. */
it('preserves both tracking settings when changing stock sync alone', async () => {
  const { connector, service, store, channels, queue } = fixture();
  store.productTrackingEnabled = true;
  store.productTrackingBy = 42;
  store.customerTrackingEnabled = true;
  store.customerTrackingBy = 12;
  await service.savePreferences(
    connector,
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
  const { connector, service, store, channels } = fixture();
  delete store.productTrackingEnabled;
  await expect(
    service.savePreferences(
      connector,
      { ...preferences, productTrackingEnabled: true },
      itemsOnly,
    ),
  ).rejects.toThrow('product tracking migration');
  expect(channels.updateVersion).not.toHaveBeenCalled();
});

/** Existing clients can still save preferences while the tenant migration is pending. */
it('requires the customer tracking migration only when enabling tracking', async () => {
  const { connector, service, store, channels } = fixture();
  delete store.customerTrackingEnabled;
  await service.savePreferences(
    connector,
    { ...preferences, customerTrackingEnabled: false },
    neither,
  );
  await expect(
    service.savePreferences(
      connector,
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
  store.autoPostBy = 42;
  await connector.disconnect(store);
  expect(channels.updateVersion).toHaveBeenCalledWith(
    store,
    expect.objectContaining({
      status: 'disconnected',
      autoPostBy: null,
      productTrackingEnabled: false,
      productTrackingBy: null,
      customerTrackingEnabled: false,
      customerTrackingBy: null,
    }),
  );
});
