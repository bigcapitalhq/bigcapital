import { Module } from '@nestjs/common';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { SaleInvoicesModule } from '../SaleInvoices/SaleInvoices.module';
import { PaymentsReceivedModule } from '../PaymentReceived/PaymentsReceived.module';
import { FeaturesModule } from '../Features/Features.module';
import { SalesChannelsController } from './SalesChannels.controller';
import { WooCommerceAuthorizationService } from './WooCommerceAuthorization.service';
import { WooCommerceCallbackController } from './WooCommerceCallback.controller';
import { SalesChannelsService } from './SalesChannels.service';
import { ChannelPostingService } from './ChannelPosting.service';
import { ChannelMappingsService } from './ChannelMappings.service';
import {
  WooCommerceClient,
  WooCommerceCredentialsService,
} from './providers/woocommerce';

@Module({
  imports: [
    TenancyModule,
    SaleInvoicesModule,
    PaymentsReceivedModule,
    FeaturesModule,
  ],
  controllers: [SalesChannelsController, WooCommerceCallbackController],
  providers: [
    SalesChannelsService,
    WooCommerceAuthorizationService,
    ChannelMappingsService,
    ChannelPostingService,
    WooCommerceClient,
    WooCommerceCredentialsService,
  ],
})
export class SalesChannelsModule {}
