import { channelProviderId } from '@/modules/SalesChannels/ChannelIdentifiers';
import type {
  ChannelConnector,
  ChannelPaymentMethod,
} from '@/modules/SalesChannels/ChannelConnector';

/** Supplies an isolated order-only adapter with no network, queues or optional features. */
export function testConnector(provider: string): ChannelConnector {
  return {
    provider: channelProviderId(provider),
    rules: {
      name: provider,
      taxKey: /^tax-[a-z]+$/,
      refundKey: /^gid:\/\/test\/Refund\/\d+$/,
      gatewayKey: /^[a-z-]+$/,
      paymentMethods: new Map<string, ChannelPaymentMethod>([
        ['card', { kind: 'clearing', label: 'Test Pay' }],
        [
          'collect',
          {
            kind: 'cashOnDelivery',
            label: 'Pay at door',
            searchAliases: ['Upon delivery'],
            referenceSuffix: ' CASH',
          },
        ],
      ]),
    },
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
