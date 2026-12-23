import { Module } from '@nestjs/common';
import { EnterpriseLicenseModule } from '@/modules/EnterpriseLicense/EnterpriseLicense.module';
import { FeaturesModule } from '@/modules/Features/Features.module';
import { SalesChannelsModule } from '@/modules/SalesChannels/SalesChannels.module';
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

@Module({
  imports: [
    SalesChannelsModule,
    TenancyModule,
    FeaturesModule,
    EnterpriseLicenseModule,
  ],
  controllers: [SalesChannelsController, WooCommerceCallbackController],
  providers: [
    ConnectorLicenseGuard,
    WooCommerceConnector,
    WooCommerceAuthorizationService,
    WooCommerceClient,
    WooCommerceCredentialsService,
  ],
})
export class SalesChannelConnectorsModule {}
