import { BadRequestException } from '@nestjs/common';
import type { ClsService } from 'nestjs-cls';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { testConnector } from '../../../../../../test/_utils/testConnector';
import { ChannelPreferencesService } from './ChannelPreferences.service';

const permissions = {
  canCreateCustomers: true,
  canCreateItems: true,
  canPost: true,
};
const request = { channelId: 8, version: 2, stockSyncEnabled: false };

/** Model an order-only installation in a workspace without stock publishing. */
function fixture() {
  const connector = testConnector('test-store');
  const store = Object.assign(new SalesChannel(), {
    provider: connector.provider,
    id: request.channelId,
    version: request.version,
    credentials: 'opaque',
    status: 'connected',
    transactionStartDate: '2025-08-01',
    syncCursor: 1000,
  });
  const channels = {
    store: jest.fn().mockResolvedValue(store),
    updateVersion: jest.fn(),
  };
  const tenancy = {
    getTenantMetadata: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
  };
  const service = new ChannelPreferencesService(
    channels as unknown as SalesChannelsApplication,
    tenancy as unknown as TenancyContext,
    { get: jest.fn().mockReturnValue(21) } as unknown as ClsService,
  );
  return { service, connector, store, channels };
}

/** A connector without inventory can still change its history window and request a catch-up. */
it('resets only the order cursor for a provider without stock sync', async () => {
  const { service, connector, store, channels } = fixture();
  const transactionStartDate = '2025-10-01';
  await service.savePreferences(
    connector,
    { ...request, transactionStartDate },
    permissions,
  );
  expect(channels.store).toHaveBeenCalledWith(
    connector.provider,
    request.channelId,
  );
  expect(channels.updateVersion).toHaveBeenCalledWith(store, {
    transactionStartDate,
    syncCursor: null,
  });
  expect(connector.requestSync).toHaveBeenCalledWith(store.id);
});

/** An unsupported opt-in must reject the whole update, including otherwise valid changes. */
it('does not partially save settings or schedule a sync when a capability is absent', async () => {
  const { service, connector, channels } = fixture();
  await expect(
    service.savePreferences(
      connector,
      {
        ...request,
        transactionStartDate: '2025-10-01',
        stockSyncEnabled: true,
      },
      permissions,
    ),
  ).rejects.toBeInstanceOf(BadRequestException);
  expect(channels.updateVersion).not.toHaveBeenCalled();
  expect(connector.requestSync).not.toHaveBeenCalled();
});
