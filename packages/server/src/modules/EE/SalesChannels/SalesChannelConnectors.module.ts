import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TenantConnectionFactory } from '@/modules/Analytics/services/TenantConnectionFactory';
import { EnterpriseLicenseModule } from '@/modules/EnterpriseLicense/EnterpriseLicense.module';
import { FeaturesModule } from '@/modules/Features/Features.module';
import { SalesChannelsModule } from '@/modules/SalesChannels/SalesChannels.module';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { ConnectorLicenseGuard } from './ConnectorLicenseGuard';
import { SalesChannelsController } from './WooCommerce/WooCommerceChannel.controller';
import { WooCommerceAuthorizationService } from './WooCommerce/WooCommerceAuthorization.service';
import { WooCommerceCallbackController } from './WooCommerce/WooCommerceCallback.controller';
import { WooCommerceSyncProcessor } from './WooCommerce/WooCommerceSync.processor';
import { WooCommerceSyncService } from './WooCommerce/WooCommerceSync.service';
import {
  WOOCOMMERCE_SYNC_QUEUE,
  WooCommerceSyncQueue,
} from './WooCommerce/WooCommerceSyncQueue.service';
import { WooCommerceWebhookController } from './WooCommerce/WooCommerceWebhook.controller';
import { WooCommerceWebhooksService } from './WooCommerce/WooCommerceWebhooks.service';
import { WooCommerceConnector } from './WooCommerce/WooCommerceConnector';
import {
  WooCommerceClient,
  WooCommerceCredentialsService,
} from './WooCommerce';

@Module({
  imports: [
    BullModule.registerQueue({ name: WOOCOMMERCE_SYNC_QUEUE }),
    SalesChannelsModule,
    TenancyModule,
    FeaturesModule,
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
    WooCommerceWebhooksService,
    WooCommerceAuthorizationService,
    WooCommerceClient,
    WooCommerceCredentialsService,
  ],
})
export class SalesChannelConnectorsModule {}
