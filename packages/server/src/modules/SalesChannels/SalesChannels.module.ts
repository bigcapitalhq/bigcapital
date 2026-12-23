import { ChannelCredentialVault } from './ChannelCredentialVault';
import { Module } from '@nestjs/common';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { SaleInvoicesModule } from '../SaleInvoices/SaleInvoices.module';
import { PaymentsReceivedModule } from '../PaymentReceived/PaymentsReceived.module';
import { FeaturesModule } from '../Features/Features.module';
import { SalesChannelsService } from './SalesChannels.service';
import { ChannelPostingService } from './ChannelPosting.service';
import { ChannelMappingsService } from './ChannelMappings.service';

@Module({
  imports: [
    TenancyModule,
    SaleInvoicesModule,
    PaymentsReceivedModule,
    FeaturesModule,
  ],
  providers: [
    SalesChannelsService,
    ChannelCredentialVault,
    ChannelMappingsService,
    ChannelPostingService,
  ],
  exports: [SalesChannelsService, ChannelCredentialVault],
})
export class SalesChannelsModule {}
