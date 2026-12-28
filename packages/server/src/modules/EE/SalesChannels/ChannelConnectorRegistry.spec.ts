import { Features } from '@/common/types/Features';
import { testConnector } from '../../../../test/_utils/testConnector';
import { ChannelConnectorRegistry } from './ChannelConnectorRegistry';

/** A second provider has its own feature and order source without a production feature flag. */
it('resolves each installed adapter and its feature independently', () => {
  const woo = testConnector('woocommerce');
  const other = testConnector('test-store');
  const registry = new ChannelConnectorRegistry([
    { connector: woo, feature: Features.WOOCOMMERCE },
    { connector: other, feature: Features.WORKSPACES },
  ]);
  expect(registry.require('woocommerce').connector).toBe(woo);
  const registration = registry.require('test-store');
  expect(registration.connector).toBe(other);
  expect(registration.feature).toBe(Features.WORKSPACES);
  expect(registration.connector.stock).toBeUndefined();
  expect(
    /** A missing provider must never fall back to an installed one. */
    () => registry.require('unknown'),
  ).toThrow('Unknown sales channel provider');
});

/** Each provider ID must select exactly one implementation. */
it('rejects duplicate registrations even when the feature differs', () => {
  expect(
    /** Simulate two modules claiming the same provider. */
    () =>
      new ChannelConnectorRegistry([
        {
          connector: testConnector('test-store'),
          feature: Features.WORKSPACES,
        },
        {
          connector: testConnector('test-store'),
          feature: Features.WOOCOMMERCE,
        },
      ]),
  ).toThrow('Duplicate sales channel provider');
});

it.each(['productTracking', 'stockSync', 'automaticPosting'] as const)(
  'rejects %s without its implementation',
  /** Validate optional services before accepting the provider. */
  (capability) => {
    const connector = testConnector('test-store');
    expect(
      /** Enable one feature on an order-only connector. */
      () =>
        new ChannelConnectorRegistry([
          {
            feature: Features.WORKSPACES,
            connector: {
              ...connector,
              capabilities: { ...connector.capabilities, [capability]: true },
            },
          },
        ]),
    ).toThrow('Inconsistent');
  },
);

/** An opt-in must be able to schedule an initial publication as well as process the stock job. */
it('rejects stock providers that cannot schedule their initial publication', () => {
  const connector = testConnector('test-store');
  expect(
    /** Register a stock processor without a queue dispatcher. */
    () =>
      new ChannelConnectorRegistry([
        {
          feature: Features.WORKSPACES,
          connector: {
            ...connector,
            capabilities: { ...connector.capabilities, stockSync: true },
            stock: { createPublisher: jest.fn() },
          },
        },
      ]),
  ).toThrow('Inconsistent stock sync support');
});
