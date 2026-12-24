import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TenantConnectionFactory } from '@/modules/Analytics/services/TenantConnectionFactory';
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

@Module({
  imports: [
    BullModule.registerQueue({ name: WOOCOMMERCE_SYNC_QUEUE }),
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
