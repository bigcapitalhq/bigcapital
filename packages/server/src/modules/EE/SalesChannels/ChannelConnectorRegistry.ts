import type { Features } from '@/common/types/Features';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import type { SalesChannelProvider } from '@/modules/SalesChannels/models/SalesChannel';

/** Binds an installed adapter to the Enterprise feature checked in each tenant. */
interface ChannelRegistration<Provider extends string> {
  readonly connector: ChannelConnector<Provider>;
  readonly feature: Features;
}

/** Resolves only connectors installed by the Enterprise module. */
export class ChannelConnectorRegistry<
  Provider extends string = SalesChannelProvider,
> {
  private readonly entries = new Map<string, ChannelRegistration<Provider>>();

  /** Rejects ambiguous providers and incomplete optional handlers at startup. */
  constructor(registrations: readonly ChannelRegistration<Provider>[]) {
    for (const registration of registrations) {
      const { provider, capabilities, products, stock } =
        registration.connector;
      if (this.entries.has(provider))
        throw new Error(`Duplicate sales channel provider: ${provider}`);
      if (capabilities.productTracking !== !!products)
        throw new Error(
          `Inconsistent product tracking support for ${provider}`,
        );
      if (capabilities.stockSync !== !!stock)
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

  /** Fails closed if a worker requests a provider that has no registration. */
  require(provider: string): ChannelRegistration<Provider> {
    const registration = this.entries.get(provider);
    if (!registration) throw new Error('Unknown sales channel provider.');
    return registration;
  }
}
