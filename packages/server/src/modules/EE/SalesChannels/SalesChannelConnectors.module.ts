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
import { SalesChannelsController } from './WooCommerce/WooCommerceChannel.controller';
import { WooCommerceAuthorizationService } from './WooCommerce/WooCommerceAuthorization.service';
import { WooCommerceCallbackController } from './WooCommerce/WooCommerceCallback.controller';
import { WooCommerceSyncProcessor } from './WooCommerce/WooCommerceSync.processor';
import { WooCommerceJobContext } from './WooCommerce/WooCommerceJobContext.service';
import { WooCommerceAutoPostProcessor } from './WooCommerce/WooCommerceAutoPost.processor';
import {
  WOOCOMMERCE_AUTO_POST_QUEUE,
  WooCommerceAutoPostQueue,
} from './WooCommerce/WooCommerceAutoPostQueue.service';
import { WooCommerceSyncService } from './WooCommerce/WooCommerceSync.service';
import { WooCommerceStockService } from './WooCommerce/WooCommerceStock.service';
import { WooCommerceStockSubscriber } from './WooCommerce/WooCommerceStock.subscriber';
import {
  WOOCOMMERCE_SYNC_QUEUE,
  WooCommerceSyncQueue,
} from './WooCommerce/WooCommerceSyncQueue.service';
import { WooCommerceWebhookController } from './WooCommerce/WooCommerceWebhook.controller';
import { WooCommerceWebhooksService } from './WooCommerce/WooCommerceWebhooks.service';
import { WooCommerceConnector } from './WooCommerce/WooCommerceConnector';
import { WooCommerceClient } from './WooCommerce/WooCommerce.client';
import { WooCommerceCredentialsService } from './WooCommerce/WooCommerceCredentials.service';
import { WooCommerceDefaultMappings } from './WooCommerce/WooCommerceDefaultMappings.service';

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
