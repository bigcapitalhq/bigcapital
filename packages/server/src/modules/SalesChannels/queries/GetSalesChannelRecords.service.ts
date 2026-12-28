import type { Ability } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import { fn, ref } from 'objection';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { ChannelMappingsService } from '../ChannelMappings.service';
import type { SalesChannel } from '../models/SalesChannel';
import { SalesChannelRecord } from '../models/SalesChannelRecord';
import { SalesChannelRefund } from '../models/SalesChannelRefund';
import type {
  ChannelMappingOptionsDto,
  ChannelRecordsQueryDto,
  SalesChannelRecordsDto,
} from '../SalesChannel.dto';
import {
  groupRefundClaims,
  postedRecordIds,
} from '../utils/ChannelRecordReview.utils';
import { savedMappings } from '../utils/ChannelSettings.utils';
import { isMissingChannelSchema } from '../utils/isMissingChannelSchema';
import { GetChannelStoreService } from './GetChannelStore.service';
import {
  filterRecordRows,
  orderRecordRows,
  selectRecordColumns,
  selectRefundColumns,
} from './GetSalesChannel.modifiers';
import { ProjectChannelRecordsService } from './ProjectChannelRecords.service';
import { reviewedPage } from './reviewedPage';

@Injectable()
export class GetSalesChannelRecordsService {
  /**
   * Combines the selected store's latest preview with current accounting evidence.
   */
  constructor(
    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,

    @Inject(SalesChannelRefund.name)
    private readonly salesChannelRefundModel: TenantModelProxy<
      typeof SalesChannelRefund
    >,

    private readonly stores: GetChannelStoreService,
    private readonly mappings: ChannelMappingsService,
    private readonly projection: ProjectChannelRecordsService,
  ) {}

  /**
   * Returns a fresh projection of the requested page against the current mappings.
   */
  async getRecords(
    ability: Ability,
    connector: ChannelConnector,
    query: ChannelRecordsQueryDto,
  ): Promise<SalesChannelRecordsDto> {
    const { channelId, page, pageSize, status, sortBy, search } = query;
    const store = await this.stores.store(connector.provider, channelId);
    if (!store?.previewId)
      return { data: [], pagination: { total: 0, page, pageSize } };

    const records = this.salesChannelRecordModel()
      .query()
      .alias('r')
      .where({ 'r.channelId': store.id, 'r.previewId': store.previewId })
      .withGraphJoined('[invoice, payment, allocation]')
      .modify(selectRecordColumns)
      .modify(filterRecordRows, query)
      .modify(orderRecordRows, query);

    const [context, duplicates] = await Promise.all([
      this.mappings.resolve(savedMappings(store), connector.rules),
      this.duplicateTransactions(store),
    ]);

    /** Only read refund documents for the orders being reviewed. */
    const review = async (rows: SalesChannelRecord[]) => {
      const claims = await this.getRefundClaims(
        store.id,
        postedRecordIds(rows),
      );
      return this.projection.projectRecords(
        store,
        connector,
        context,
        rows,
        groupRefundClaims(claims ?? []),
        claims !== undefined ? ability : undefined,
        duplicates,
      );
    };

    // Issues and readiness depend on live mappings and linked documents, not just the snapshot.
    if (
      search?.trim() ||
      sortBy === 'status' ||
      status === 'ready' ||
      status === 'review' ||
      status === 'waiting'
    ) {
      return reviewedPage(
        query,
        connector.rules,
        /** Review bounded batches when the filter needs calculated values. */
        async (offset, limit) =>
          review(await records.clone().offset(offset).limit(limit)),
      );
    }

    const { results, pagination } = await records.pagination(
      page - 1,
      pageSize,
    );
    return { data: await review(results), pagination };
  }

  /**
   * Finds duplicate payment references across the current preview, including orders on other pages.
   */
  private async duplicateTransactions(
    store: SalesChannel,
  ): Promise<Set<string>> {
    const matches = await this.salesChannelRecordModel()
      .query()
      .where({ channelId: store.id, previewId: store.previewId })
      .select(SalesChannelRecord.transactionIdExpression().as('transactionId'))
      .groupBy('transactionId')
      .having(fn.count(ref('id')), '>', 1)
      .castTo<{ transactionId: string | Buffer }[]>();
    const duplicates = new Set<string>();
    for (const match of matches) {
      const id = match.transactionId?.toString();
      if (id) duplicates.add(id);
    }
    return duplicates;
  }

  /**
   * Reads only distinct gateway and tax identifiers when the mapping dialog needs them.
   */
  async getMappingOptions(
    connector: ChannelConnector,
    channelId?: number,
  ): Promise<ChannelMappingOptionsDto> {
    const store = await this.stores.store(connector.provider, channelId);
    if (!store?.previewId) return { methods: [], rateIds: [] };
    const rows = await this.salesChannelRecordModel()
      .query()
      .where({ channelId: store.id, previewId: store.previewId })
      .distinct(
        fn('JSON_UNQUOTE', fn('JSON_EXTRACT', ref('snapshot'), '$.method')).as(
          'method',
        ),
        fn('JSON_EXTRACT', ref('snapshot'), '$.lines[*].rateId').as('rateIds'),
      )
      .castTo<{ method: string; rateIds: string | null }[]>();
    const methods = new Set<string>();
    const rateIds = new Set<string>();
    for (const row of rows) {
      if (row.method) methods.add(row.method);
      if (row.rateIds) {
        for (const id of JSON.parse(row.rateIds)) if (id) rateIds.add(id);
      }
    }
    return { methods: [...methods], rateIds: [...rateIds] };
  }

  /**
   * Reads the posted orders' refund claims in revision order when the refund table exists.
   */
  private async getRefundClaims(
    channelId: number,
    postedIds: number[],
  ): Promise<SalesChannelRefund[] | undefined> {
    if (!postedIds.length) return [];

    try {
      return await this.salesChannelRefundModel()
        .query()
        .alias('r')
        .withGraphJoined('[creditNote, refundPayment]')
        .where('r.channelId', channelId)
        .whereIn('r.recordId', postedIds)
        .orderBy('r.id')
        .modify(selectRefundColumns);
    } catch (error) {
      // Tenants awaiting the refund migration can still view their invoices.
      if (!isMissingChannelSchema(error)) throw error;
      return undefined;
    }
  }
}
