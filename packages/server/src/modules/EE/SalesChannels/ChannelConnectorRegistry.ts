import type { Features } from '@/common/types/Features';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import type { SalesChannelProvider } from '@/modules/SalesChannels/ChannelIdentifiers';

/** Binds an installed adapter to the Enterprise feature checked in each tenant. */
interface ChannelRegistration {
  readonly connector: ChannelConnector;
  readonly feature: Features;
}

/** Resolves only connectors installed by the Enterprise module. */
export class ChannelConnectorRegistry {
  private readonly entries = new Map<string, ChannelRegistration>();

  /** Rejects ambiguous providers and incomplete optional handlers at startup. */
  constructor(registrations: readonly ChannelRegistration[]) {
    for (const registration of registrations) {
      const { provider, capabilities, products, stock } =
        registration.connector;
      if (this.entries.has(provider))
        throw new Error(`Duplicate sales channel provider: ${provider}`);
      if (capabilities.productTracking !== !!products)
        throw new Error(
          `Inconsistent product tracking support for ${provider}`,
        );
      if (
        capabilities.stockSync !== !!stock ||
        capabilities.stockSync !== !!registration.connector.requestStockSync
      )
        throw new Error(`Inconsistent stock sync support for ${provider}`);
      if (
        capabilities.automaticPosting !==
        !!registration.connector.requestAutoPost
      )
        throw new Error(
          `Inconsistent automatic posting support for ${provider}`,
        );
      this.entries.set(provider, registration);
    }
  }

  /** Limit inventory event fan-out to registered providers that can publish stock. */
  get stockProviders(): SalesChannelProvider[] {
    const providers: SalesChannelProvider[] = [];
    for (const { connector } of this.entries.values()) {
      if (connector.capabilities.stockSync) providers.push(connector.provider);
    }
    return providers;
  }

  /** Fails closed if a worker requests a provider that has no registration. */
  require(provider: string): ChannelRegistration {
    const registration = this.entries.get(provider);
    if (!registration) throw new Error('Unknown sales channel provider.');
    return registration;
  }
}
