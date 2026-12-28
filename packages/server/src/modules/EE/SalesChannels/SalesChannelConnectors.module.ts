import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AccountsModule } from '@/modules/Accounts/Accounts.module';
import { TenantConnectionFactory } from '@/modules/Analytics/services/TenantConnectionFactory';
import { CustomersModule } from '@/modules/Customers/Customers.module';
import { EnterpriseLicenseModule } from '@/modules/EnterpriseLicense/EnterpriseLicense.module';
import { FeaturesModule } from '@/modules/Features/Features.module';
import { ImportModule } from '@/modules/Import/Import.module';
import { SalesChannelsModule } from '@/modules/SalesChannels/SalesChannels.module';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { ChannelConnectorRegistry } from './ChannelConnectorRegistry';
import { ConnectorLicenseGuard } from './ConnectorLicenseGuard';
import { ChannelAutoPostProcessor } from './shared/processors/ChannelAutoPost.processor';
import { ChannelConnectionService } from './shared/connections/ChannelConnection.service';
import { ChannelConnectionValidator } from './shared/connections/ChannelConnectionValidator';
import { ChannelCredentialsService } from './shared/credentials/ChannelCredentials.service';
import { ChannelDefaultMappingsService } from './shared/mappings/ChannelDefaultMappings.service';
import { ChannelJobContext } from './shared/processors/ChannelJobContext.service';
import { ChannelPreferencesService } from './shared/preferences/ChannelPreferences.service';
import { ChannelStockSubscriber } from './shared/subscribers/ChannelStock.subscriber';
import { ChannelSyncProcessor } from './shared/processors/ChannelSync.processor';
import { ChannelSyncService } from './shared/sync/ChannelSync.service';
import { WooCommerceClient } from './WooCommerce/client/WooCommerce.client';
import { WooCommerceCallbackController } from './WooCommerce/controllers/WooCommerceCallback.controller';
import { SalesChannelsController } from './WooCommerce/controllers/WooCommerceChannel.controller';
import { WooCommerceWebhookController } from './WooCommerce/controllers/WooCommerceWebhook.controller';
import { WooCommerceOrderSource } from './WooCommerce/orders/WooCommerceOrderSource';
import { WooCommerceProductSource } from './WooCommerce/orders/WooCommerceProductSource';
import { WooCommerceAutoPostProcessor } from './WooCommerce/processors/WooCommerceAutoPost.processor';
import { WooCommerceSyncProcessor } from './WooCommerce/processors/WooCommerceSync.processor';
import {
  WOOCOMMERCE_AUTO_POST_QUEUE,
  WooCommerceAutoPostQueue,
} from './WooCommerce/queues/WooCommerceAutoPostQueue.service';
import {
  WOOCOMMERCE_SYNC_QUEUE,
  WooCommerceSyncQueue,
} from './WooCommerce/queues/WooCommerceSyncQueue.service';
import { WooCommerceAnalyticsService } from './WooCommerce/services/WooCommerceAnalytics.service';
import { WooCommerceAuthorizationService } from './WooCommerce/services/WooCommerceAuthorization.service';
import { WooCommerceCredentialsService } from './WooCommerce/services/WooCommerceCredentials.service';
import { WooCommerceStockService } from './WooCommerce/services/WooCommerceStock.service';
import { WooCommerceWebhooksService } from './WooCommerce/services/WooCommerceWebhooks.service';
import { WooCommerceConnector } from './WooCommerce/WooCommerceConnector';
import { wooCommerceProvider } from './WooCommerce/WooCommerceRules';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: WOOCOMMERCE_SYNC_QUEUE },
      { name: WOOCOMMERCE_AUTO_POST_QUEUE },
    ),
    AccountsModule,
    CustomersModule,
    SalesChannelsModule,
    TenancyModule,
    FeaturesModule,
    ImportModule,
    EnterpriseLicenseModule,
  ],
  controllers: [
    SalesChannelsController,
    WooCommerceCallbackController,
    WooCommerceWebhookController,
  ],
  providers: [
    ConnectorLicenseGuard,
    TenantConnectionFactory,
    WooCommerceConnector,
    WooCommerceOrderSource,
    WooCommerceProductSource,
    {
      provide: ChannelConnectorRegistry,
      inject: [WooCommerceConnector],
      /** Associate installed providers with the same features as their guarded routes. */
      useFactory: (woo: WooCommerceConnector) =>
        new ChannelConnectorRegistry([
          { connector: woo, feature: wooCommerceProvider.feature },
        ]),
    },
    ChannelConnectionService,
    ChannelConnectionValidator,
    ChannelCredentialsService,
    ChannelDefaultMappingsService,
    ChannelPreferencesService,
    ChannelJobContext,
    ChannelSyncProcessor,
    ChannelAutoPostProcessor,
    ChannelSyncService,
    ChannelStockSubscriber,
    WooCommerceAutoPostQueue,
    WooCommerceAutoPostProcessor,
    WooCommerceSyncQueue,
    WooCommerceSyncProcessor,
    WooCommerceStockService,
    WooCommerceWebhooksService,
    WooCommerceAnalyticsService,
    WooCommerceAuthorizationService,
    WooCommerceClient,
    WooCommerceCredentialsService,
  ],
})
export class SalesChannelConnectorsModule {}
