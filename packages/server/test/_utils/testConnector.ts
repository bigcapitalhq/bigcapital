import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';

/** Supplies an isolated order-only adapter with no network, queues or optional features. */
export function testConnector<Provider extends string>(
  provider: Provider,
): ChannelConnector<Provider> {
  return {
    provider,
    rules: { name: provider, taxKey: /^tax-[a-z]+$/ },
    capabilities: {
      webhooks: false,
      refunds: false,
      automaticPosting: false,
      productTracking: false,
      customerTracking: false,
      stockSync: false,
    },
    orders: {
      scan: jest.fn().mockResolvedValue([]),
      scanWindow: jest.fn().mockResolvedValue([]),
      changedOrder: jest.fn(),
    },
    settings: jest
      .fn()
      .mockReturnValue({ configured: true, authorizationAvailable: true }),
    isWaiting: jest.fn().mockReturnValue(false),
    invoiceReference: jest.fn(),
    transactionClaim: jest.fn(),
    requestSync: jest.fn(),
    disconnect: jest.fn(),
  };
}
