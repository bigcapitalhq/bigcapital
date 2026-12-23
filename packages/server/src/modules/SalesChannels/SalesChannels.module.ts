import { Module } from '@nestjs/common';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { SaleInvoicesModule } from '../SaleInvoices/SaleInvoices.module';
import { PaymentsReceivedModule } from '../PaymentReceived/PaymentsReceived.module';
import { FeaturesModule } from '../Features/Features.module';
import {
  SalesChannelsController,
  ShopifyChannelController,
} from './SalesChannels.controller';
import { WooCommerceAuthorizationService } from './WooCommerceAuthorization.service';
import { WooCommerceCallbackController } from './WooCommerceCallback.controller';
import { SalesChannelsService } from './SalesChannels.service';
import { ChannelPostingService } from './ChannelPosting.service';
import { ChannelMappingsService } from './ChannelMappings.service';
import {
  WooCommerceClient,
  WooCommerceCredentialsService,
} from './providers/woocommerce';
import { ShopifyAppController } from './providers/shopify/ShopifyApp.controller';
import { ShopifyUninstallService } from './providers/shopify/ShopifyUninstall.service';
import { ShopifyApi } from './providers/shopify/ShopifyApi';
import { ShopifyConnectionService } from './providers/shopify/ShopifyConnection.service';
import { ShopifyPairingService } from './providers/shopify/ShopifyPairing.service';
import { ShopifyOrdersClient } from './providers/shopify/ShopifyOrders.client';
import { ChannelCredentialVault } from './ChannelCredentialVault';

@Module({
  imports: [
    TenancyModule,
    SaleInvoicesModule,
    PaymentsReceivedModule,
    FeaturesModule,
  ],
  controllers: [
    SalesChannelsController,
    ShopifyChannelController,
    ShopifyAppController,
    WooCommerceCallbackController,
  ],
  providers: [
    SalesChannelsService,
    ChannelCredentialVault,
    ShopifyApi,
    ShopifyOrdersClient,
    ShopifyPairingService,
    ShopifyUninstallService,
    ShopifyConnectionService,
    WooCommerceAuthorizationService,
    ChannelMappingsService,
    ChannelPostingService,
    WooCommerceClient,
    WooCommerceCredentialsService,
  ],
})
export class SalesChannelsModule {}
