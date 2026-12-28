import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type {
  ChannelAutoPostSelection,
  ChannelConnector,
} from '../ChannelConnector';
import { ChannelMappingsService } from '../ChannelMappings.service';
import { savedMappings } from '../utils/ChannelSettings.utils';
import { SalesChannelRecord } from '../models/SalesChannelRecord';
import type { ChannelRecordDto } from '../SalesChannel.dto';
import { GetAutoPostStoreService } from './GetAutoPostStore.service';
import { ProjectChannelRecordsService } from './ProjectChannelRecords.service';

@Injectable()
export class FindReadyChannelOrdersService {
  /**
   * Evaluates pending orders with the same projection used by the register.
   */
  constructor(
    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,

    private readonly stores: GetAutoPostStoreService,
    private readonly mappings: ChannelMappingsService,
    private readonly projection: ProjectChannelRecordsService,
  ) {}

  /**
   * Select ready revisions in the background without putting order details in the queue.
   */
  async findReady(
    channelId: number,
    connector: ChannelConnector,
    selection?: ChannelAutoPostSelection,
  ): Promise<Pick<ChannelRecordDto, 'id' | 'revision'>[]> {
    const store = await this.stores.autoPostStore(channelId, connector);
    if (!store) return [];

    // Retain excluded orders for duplicate detection but skip historical documents and refunds.
    const pending = this.salesChannelRecordModel()
      .query()
      .where({ channelId, previewId: store.previewId })
      .whereNull('paymentClaim')
      .whereNull('invoiceId')
      .whereNull('paymentId')
      .orderBy('id');
    // Webhooks and restores need only their affected orders. Approval still checks the entire register under lock.
    if (selection) {
      if ('orderId' in selection) pending.where('orderId', selection.orderId);
      else pending.whereIn('id', selection.recordIds);
    }
    const rows = await pending;
    if (!rows.length) return [];
    const context = await this.mappings.resolve(
      savedMappings(store),
      connector.rules,
    );
    const records = await this.projection.projectRecords(
      store,
      connector,
      context,
      rows,
    );
    const ready: Pick<ChannelRecordDto, 'id' | 'revision'>[] = [];
    for (const { id, revision, status } of records) {
      if (status === 'ready') ready.push({ id, revision });
    }
    return ready;
  }
}
