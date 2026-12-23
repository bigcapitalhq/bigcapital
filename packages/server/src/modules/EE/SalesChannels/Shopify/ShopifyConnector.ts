import { ConflictException, Injectable } from '@nestjs/common';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import type { ChannelPreviewDto } from '@/modules/SalesChannels/SalesChannel.dto';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import {
  fingerprint,
  previewWindow,
} from '@/modules/SalesChannels/ChannelOrderPreview';
import { ShopifyConnectionService } from './ShopifyConnection.service';
import { ShopifyOrdersClient } from './ShopifyOrders.client';
import { shopifyRules } from './ShopifyRules';

@Injectable()
export class ShopifyConnector implements ChannelConnector {
  readonly provider = 'shopify';
  readonly rules = shopifyRules;

  /** Reads Shopify through the active workspace's verified installation. */
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly shopify: ShopifyConnectionService,
    private readonly orders: ShopifyOrdersClient,
  ) {}

  /** Offers installation only for a configured Shopify listing. */
  settings(timezone: string) {
    const installationUrl = this.shopify.installationUrl();
    return {
      provider: this.provider,
      timezone,
      installationUrl,
      configured: this.shopify.isConfigured(),
      authorizationAvailable: !!installationUrl,
    };
  }

  /** Keeps accounting writes disabled until explicitly enabled by the deployment. */
  postingEnabled() {
    return this.shopify.postingEnabled();
  }

  /** Releases the installation reservation as well as local credentials. */
  disconnect(version: number) {
    return this.shopify.disconnect(version);
  }

  /** Identifies Shopify orders that have not yet been paid. */
  isWaiting(status: string) {
    return ['PENDING', 'AUTHORIZED'].includes(status);
  }

  /** Names the invoice by immutable source ID, independent of the store's current label. */
  invoiceReference(channelId: number, orderId: string) {
    return (
      'Shopify ' +
      channelId +
      ' #' +
      orderId.replace('gid://shopify/Order/', '')
    );
  }

  /** Scopes Shopify claims to the permanent channel and preserves all existing Woo claims. */
  transactionClaim(channelId: number, transactionId: string) {
    return fingerprint(this.provider, channelId, transactionId);
  }

  /** Reads a complete channel preview in the workspace calendar before acquiring any locks. */
  async scan(store: SalesChannel, body: ChannelPreviewDto) {
    const metadata = await this.tenancy.getTenantMetadata();
    const timezone = metadata.timezone || 'UTC';
    const window = previewWindow(body, timezone);
    const session = await this.shopify.session(store);
    return this.orders.scan(session, window, timezone);
  }

  /** Rejects an order that lost its payment evidence after the initial scan. */
  async currentSourceHash(store: SalesChannel, orderId: string) {
    const session = await this.shopify.session(store);
    const { timezone } = await this.tenancy.getTenantMetadata();
    const current = await this.orders.read(session, orderId, timezone || 'UTC');
    if (current.orderId !== orderId || current.issues.length)
      throw new ConflictException(
        'The order needs review. Refresh the preview.',
      );
    return current.sourceHash;
  }
}
