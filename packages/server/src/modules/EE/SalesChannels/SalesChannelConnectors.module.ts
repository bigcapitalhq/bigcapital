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
import { ConnectorLicenseGuard } from './ConnectorLicenseGuard';
import { WooCommerceClient } from './WooCommerce/client/WooCommerce.client';
import { WooCommerceCallbackController } from './WooCommerce/controllers/WooCommerceCallback.controller';
import { SalesChannelsController } from './WooCommerce/controllers/WooCommerceChannel.controller';
import { WooCommerceWebhookController } from './WooCommerce/controllers/WooCommerceWebhook.controller';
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
import { WooCommerceAuthorizationService } from './WooCommerce/services/WooCommerceAuthorization.service';
import { WooCommerceCredentialsService } from './WooCommerce/services/WooCommerceCredentials.service';
import { WooCommerceDefaultMappings } from './WooCommerce/services/WooCommerceDefaultMappings.service';
import { WooCommerceJobContext } from './WooCommerce/services/WooCommerceJobContext.service';
import { WooCommerceStockService } from './WooCommerce/services/WooCommerceStock.service';
import { WooCommerceSyncService } from './WooCommerce/services/WooCommerceSync.service';
import { WooCommerceWebhooksService } from './WooCommerce/services/WooCommerceWebhooks.service';
import { WooCommerceStockSubscriber } from './WooCommerce/subscribers/WooCommerceStock.subscriber';
import { WooCommerceConnector } from './WooCommerce/WooCommerceConnector';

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
    WooCommerceDefaultMappings,
    WooCommerceJobContext,
    WooCommerceAutoPostQueue,
    WooCommerceAutoPostProcessor,
    WooCommerceSyncQueue,
    WooCommerceSyncProcessor,
    WooCommerceSyncService,
    WooCommerceStockService,
    WooCommerceStockSubscriber,
    WooCommerceWebhooksService,
    WooCommerceAuthorizationService,
    WooCommerceClient,
    WooCommerceCredentialsService,
  ],
})
export class SalesChannelConnectorsModule {}
