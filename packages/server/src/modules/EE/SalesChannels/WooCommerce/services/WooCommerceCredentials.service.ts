import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import jwtConfig from '@/common/config/jwt';
import wooCommerceConfig from '@/common/config/woocommerce';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { assertChannelProvider } from '@/modules/SalesChannels/utils/ChannelSettings.utils';
import {
  ChannelCredentialsService,
  type ChannelCredentialSettings,
} from '../../shared/credentials/ChannelCredentials.service';
import { localWebapp } from '../client/WooCommerce.local';
import type { WooCommerceCredentials } from '../types/WooCommerce.types';
import { wooCommerceProvider, wooCommerceRules } from '../WooCommerceRules';

@Injectable()
export class WooCommerceCredentialsService {
  /**
   * Reads the deployment key used to protect store credentials.
   */
  constructor(
    @Inject(wooCommerceConfig.KEY)
    private readonly config: ConfigType<typeof wooCommerceConfig>,
    @Inject(jwtConfig.KEY)
    private readonly jwt: ConfigType<typeof jwtConfig>,
    private readonly envelopes: ChannelCredentialsService,
  ) {}

  /** Allow the application secret only for self-hosted loopback development. */
  private settings(): ChannelCredentialSettings {
    return {
      provider: wooCommerceProvider.id,
      name: wooCommerceRules.name,
      encryptionKey: this.config.encryptionKey,
      developmentSecret:
        !this.config.encryptionKey && localWebapp(this.config)
          ? this.jwt.secret
          : undefined,
    };
  }

  /** Reports whether this installation can encrypt and reopen WooCommerce credentials. */
  isConfigured(): boolean {
    return this.envelopes.isConfigured(this.settings());
  }

  /** Keep the authenticated store identity compatible with existing WooCommerce connections. */
  storeContext(organizationId: string, url: string) {
    return this.envelopes.storeContext(
      wooCommerceProvider.id,
      organizationId,
      url,
    );
  }

  /**
   * Opens only the credential envelope issued to this organization and store.
   */
  decryptStore(store: SalesChannel, organizationId: string) {
    assertChannelProvider(store, wooCommerceProvider.id);
    return this.decrypt(
      store.credentials,
      this.storeContext(organizationId, store.storeUrl),
    );
  }

  /** Issue an opaque WooCommerce webhook route for the workspace. */
  webhookRoute(organizationId: string): string {
    return this.envelopes.webhookRoute(this.settings(), organizationId);
  }

  /** Read the organization only from authenticated WooCommerce webhook routes. */
  webhookOrganization(route: string): string | undefined {
    return this.envelopes.webhookOrganization(this.settings(), route);
  }

  /**
   * Seals the consumer pair with its signing mode and hooks under the workspace and store identity.
   */
  encrypt(
    { consumerKey, consumerSecret, signed, webhooks }: WooCommerceCredentials,
    context: string,
  ): string {
    return this.envelopes.seal(
      this.settings(),
      JSON.stringify({ consumerKey, consumerSecret, signed, webhooks }),
      context,
    );
  }

  /**
   * Opens a versioned envelope exclusively in its original workspace and store.
   */
  decrypt(value: string, context: string): WooCommerceCredentials {
    return JSON.parse(this.envelopes.open(this.settings(), value, context));
  }
}
