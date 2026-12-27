import { Module } from '@nestjs/common';
import { CreditNotesModule } from '../CreditNotes/CreditNotes.module';
import { CreditNoteRefundsModule } from '../CreditNoteRefunds/CreditNoteRefunds.module';
import { ChannelRefundService } from './ChannelRefund.service';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { SaleInvoicesModule } from '../SaleInvoices/SaleInvoices.module';
import { PaymentsReceivedModule } from '../PaymentReceived/PaymentsReceived.module';
import { FeaturesModule } from '../Features/Features.module';
import { SalesChannelsService } from './SalesChannels.service';
import { ChannelPostingService } from './ChannelPosting.service';
import { ChannelUndoService } from './ChannelUndo.service';
import { ChannelUndoRefundsService } from './ChannelUndoRefunds.service';
import { ChannelPostingSubscriber } from './ChannelPosting.subscriber';
import { ChannelProductService } from './ChannelProduct.service';
import { ChannelCustomerService } from './ChannelCustomer.service';
import { ChannelTrackingService } from './ChannelTracking.service';
import { ChannelMappingsService } from './ChannelMappings.service';

@Module({
  imports: [
    TenancyModule,
    CreditNotesModule,
    CreditNoteRefundsModule,
    SaleInvoicesModule,
    PaymentsReceivedModule,
    FeaturesModule,
  ],
  providers: [
    SalesChannelsService,
    ChannelMappingsService,
    ChannelPostingService,
    ChannelUndoService,
    ChannelUndoRefundsService,
    ChannelPostingSubscriber,
    ChannelProductService,
    ChannelCustomerService,
    ChannelTrackingService,
    ChannelRefundService,
  ],
  exports: [SalesChannelsService],
})
export class SalesChannelsModule {}
