import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelCredentialVault } from '@/modules/SalesChannels/ChannelCredentialVault';
import type { WooCommerceCredentials } from './WooCommerce.types';

@Injectable()
export class WooCommerceCredentialsService extends ChannelCredentialVault {
  /** Reads the deployment key used to protect store credentials. */
  constructor(config: ConfigService) {
    super(config);
  }

  /** Seals the consumer pair with its signing mode and authenticates the caller's workspace and store identity. */
  encrypt(
    { consumerKey, consumerSecret, signed }: WooCommerceCredentials,
    context: string,
  ): string {
    return this.seal({ consumerKey, consumerSecret, signed }, context);
  }

  /** Opens a versioned envelope exclusively in its original workspace and store. */
  decrypt(value: string, context: string): WooCommerceCredentials {
    return this.open(value, context) as WooCommerceCredentials;
  }
}
