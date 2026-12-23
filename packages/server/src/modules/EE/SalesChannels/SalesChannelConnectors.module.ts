import { Module } from '@nestjs/common';
import { EnterpriseLicenseModule } from '@/modules/EnterpriseLicense/EnterpriseLicense.module';
import { FeaturesModule } from '@/modules/Features/Features.module';
import { SalesChannelsModule } from '@/modules/SalesChannels/SalesChannels.module';
import { StripeInvoicePaymentReceiptRepository } from '@/modules/StripePayment/repositories/StripeInvoicePaymentReceipt.repository';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { ConnectorLicenseGuard } from './ConnectorLicenseGuard';
import { SalesChannelsController } from './WooCommerce/WooCommerceChannel.controller';
import { WooCommerceAuthorizationService } from './WooCommerce/WooCommerceAuthorization.service';
import { WooCommerceCallbackController } from './WooCommerce/WooCommerceCallback.controller';
import { WooCommerceConnector } from './WooCommerce/WooCommerceConnector';
import {
  WooCommerceClient,
  WooCommerceCredentialsService,
} from './WooCommerce';
import { StripeChannelController } from './Stripe/StripeChannel.controller';
import { StripeCheckoutClient } from './Stripe/StripeCheckout.client';
import { StripeConnector } from './Stripe/StripeConnector';
import { ShopifyConnector } from './Shopify/ShopifyConnector';
import { ShopifyApi } from './Shopify/ShopifyApi';
import { ShopifyOrdersClient } from './Shopify/ShopifyOrders.client';
import { ShopifyPairingService } from './Shopify/ShopifyPairing.service';
import { ShopifyUninstallService } from './Shopify/ShopifyUninstall.service';
import { ShopifyConnectionService } from './Shopify/ShopifyConnection.service';
import { ShopifyChannelController } from './Shopify/ShopifyChannel.controller';
import { ShopifyAppController } from './Shopify/ShopifyApp.controller';

@Module({
  imports: [
    SalesChannelsModule,
    TenancyModule,
    FeaturesModule,
    EnterpriseLicenseModule,
  ],
  controllers: [
    SalesChannelsController,
    WooCommerceCallbackController,
    ShopifyChannelController,
    ShopifyAppController,
    StripeChannelController,
  ],
  providers: [
    ConnectorLicenseGuard,
    WooCommerceConnector,
    WooCommerceAuthorizationService,
    WooCommerceClient,
    WooCommerceCredentialsService,
    ShopifyConnector,
    ShopifyApi,
    ShopifyOrdersClient,
    ShopifyPairingService,
    ShopifyUninstallService,
    ShopifyConnectionService,
    StripeConnector,
    StripeCheckoutClient,
    StripeInvoicePaymentReceiptRepository,
  ],
})
export class SalesChannelConnectorsModule {}
