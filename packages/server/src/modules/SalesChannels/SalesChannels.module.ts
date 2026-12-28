import { Module } from '@nestjs/common';
import { DatabaseColumn } from '@/models/DatabaseColumn';
import { CreditNotesModule } from '../CreditNotes/CreditNotes.module';
import { CreditNoteRefundsModule } from '../CreditNoteRefunds/CreditNoteRefunds.module';
import { ChannelRefundService } from './ChannelRefund.service';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { RegisterTenancyModel } from '../Tenancy/TenancyModels/Tenancy.module';
import { SaleInvoicesModule } from '../SaleInvoices/SaleInvoices.module';
import { PaymentsReceivedModule } from '../PaymentReceived/PaymentsReceived.module';
import { FeaturesModule } from '../Features/Features.module';
import { SalesChannelsApplication } from './SalesChannelsApplication.service';
import { GetChannelConnectionsService } from './queries/GetChannelConnections.service';
import { GetChannelStoreService } from './queries/GetChannelStore.service';
import { GetActiveChannelStoreService } from './queries/GetActiveChannelStore.service';
import { GetSalesChannelService } from './queries/GetSalesChannel.service';
import { GetSalesChannelRecordsService } from './queries/GetSalesChannelRecords.service';
import { ProjectChannelRecordsService } from './queries/ProjectChannelRecords.service';
import { GetAutoPostStoreService } from './queries/GetAutoPostStore.service';
import { FindReadyChannelOrdersService } from './queries/FindReadyChannelOrders.service';
import { UpdateChannelVersionService } from './commands/UpdateChannelVersion.service';
import { ChangeChannelStatusService } from './commands/ChangeChannelStatus.service';
import { SaveChannelMappingsService } from './commands/SaveChannelMappings.service';
import { PreviewChannelOrdersService } from './commands/PreviewChannelOrders.service';
import { SaveChannelPreviewService } from './commands/SaveChannelPreview.service';
import { PostChannelOrderAutomaticallyService } from './commands/PostChannelOrderAutomatically.service';
import { BulkChannelRecordActionService } from './commands/BulkChannelRecordAction.service';
import { ApplyChannelRecordActionService } from './commands/ApplyChannelRecordAction.service';
import { ChannelPostingService } from './ChannelPosting.service';
import { ChannelUndoService } from './ChannelUndo.service';
import { ChannelUndoRefundsService } from './ChannelUndoRefunds.service';
import { ChannelPostingSubscriber } from './ChannelPosting.subscriber';
import { ChannelProductService } from './ChannelProduct.service';
import { ChannelCustomerService } from './ChannelCustomer.service';
import { ChannelTrackingService } from './ChannelTracking.service';
import { ChannelMappingsService } from './ChannelMappings.service';
import { SalesChannel } from './models/SalesChannel';
import { SalesChannelCustomer } from './models/SalesChannelCustomer';
import { SalesChannelProduct } from './models/SalesChannelProduct';
import { SalesChannelRecord } from './models/SalesChannelRecord';
import { SalesChannelRefund } from './models/SalesChannelRefund';
import { SalesChannelStock } from './models/SalesChannelStock';

const models = [
  RegisterTenancyModel(DatabaseColumn),
  RegisterTenancyModel(SalesChannel),
  RegisterTenancyModel(SalesChannelCustomer),
  RegisterTenancyModel(SalesChannelProduct),
  RegisterTenancyModel(SalesChannelRecord),
  RegisterTenancyModel(SalesChannelRefund),
  RegisterTenancyModel(SalesChannelStock),
];

@Module({
  imports: [
    TenancyModule,
    ...models,
    CreditNotesModule,
    CreditNoteRefundsModule,
    SaleInvoicesModule,
    PaymentsReceivedModule,
    FeaturesModule,
  ],
  providers: [
    SalesChannelsApplication,
    GetChannelConnectionsService,
    GetChannelStoreService,
    GetActiveChannelStoreService,
    GetSalesChannelService,
    GetSalesChannelRecordsService,
    ProjectChannelRecordsService,
    GetAutoPostStoreService,
    FindReadyChannelOrdersService,
    UpdateChannelVersionService,
    ChangeChannelStatusService,
    SaveChannelMappingsService,
    PreviewChannelOrdersService,
    SaveChannelPreviewService,
    PostChannelOrderAutomaticallyService,
    BulkChannelRecordActionService,
    ApplyChannelRecordActionService,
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
  exports: [SalesChannelsApplication, ...models],
})
export class SalesChannelsModule {}
