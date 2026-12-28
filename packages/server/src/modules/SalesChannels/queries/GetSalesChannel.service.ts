import type { Ability } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { ChannelMappingsService } from '../ChannelMappings.service';
import { canPost } from '../ChannelPayments';
import { isPosted } from '../utils/ChannelRecordReview.utils';
import { canRefund, type RefundLink } from '../ChannelRefunds';
import { savedMappings } from '../utils/ChannelSettings.utils';
import { isMissingChannelSchema } from '../utils/isMissingChannelSchema';
import { SalesChannelRecord } from '../models/SalesChannelRecord';
import { SalesChannelRefund } from '../models/SalesChannelRefund';
import type { SalesChannelDto } from '../SalesChannel.dto';
import { GetChannelStoreService } from './GetChannelStore.service';
import {
  ProjectChannelRecordsService,
  type RegisterRow,
} from './ProjectChannelRecords.service';

@Injectable()
export class GetSalesChannelService {
  /**
   * Combines the selected store and its current accounting settings for review.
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
   * Returns a fresh projection of the latest preview against the current mappings.
   */
  async getChannel(
    ability: Ability,
    connector: ChannelConnector,
    channelId?: number | null,
  ): Promise<SalesChannelDto> {
    const { provider } = connector;
    // A cancelled new-store approval has no register, even if other stores exist.
    const store =
      channelId === null
        ? undefined
        : await this.stores.store(provider, channelId);
    const mappings = savedMappings(store);
    const context = await this.mappings.resolve(mappings, connector.rules);
    const result: SalesChannelDto = {
      ...connector.settings(),
      id: store?.id,
      canPost: canPost(ability),
      canRefund: canRefund(ability),
      currency: context.currency,
      status: store?.status ?? 'disconnected',
      name: store?.name ?? '',
      storeUrl: store?.storeUrl ?? '',
      version: store?.version ?? 0,
      webhooksEnabled: !!store?.webhookRoute,
      stockSyncEnabled: store?.stockSyncVersion != null,
      autoPostEnabled: !!store?.autoPostBy,
      productTrackingEnabled: !!store?.productTrackingEnabled,
      customerTrackingEnabled: !!store?.customerTrackingEnabled,
      transactionStartDate: store?.transactionStartDate ?? undefined,
      ordersChanged: !!store?.pendingWebhook,
      lastSyncAt: store?.lastSyncAt?.toISOString(),
      mappings,
      records: [],
    };
    if (!store?.previewId) return result;
    const rows = await this.salesChannelRecordModel()
      .query()
      .alias('r')
      .leftJoinRelated('[invoice, payment, allocation]')
      .where({ 'r.channelId': store.id, 'r.previewId': store.previewId })
      .select(
        'r.*',
        'invoice.referenceNo as invoiceReference',
        'invoice.deliveredAt',
        'invoice.paymentAmount as paidAmount',
        'payment.referenceNo as paymentReference',
        'payment.amount as paymentAmount',
        'allocation.paymentAmount as allocatedAmount',
      )
      .orderBy('r.id', 'desc')
      .castTo<RegisterRow[]>();
    const refundClaims = new Map<number, RefundLink[]>();
    const postedIds = rows
      .filter(
        /** Only a posted sale can have a credit in this workspace. */
        isPosted,
      )
      .map(
        /**
         * Include claims even if the store no longer returns a refund.
         */
        (row) => row.id,
      );
    let undoAbility: Ability | undefined = ability;
    if (postedIds.length) {
      try {
        const claims = await this.salesChannelRefundModel()
          .query()
          .alias('r')
          .leftJoinRelated('[creditNote, refundPayment]')
          .where('r.channelId', store.id)
          .whereIn('r.recordId', postedIds)
          .orderBy('r.id')
          .select(
            'r.recordId',
            'r.refundId',
            'r.creditHash',
            'r.creditNoteId',
            'r.refundPaymentId',
            'creditNote.amount as creditAmount',
            'creditNote.refundedAmount',
            'creditNote.invoicesAmount',
            'refundPayment.amount as returnedAmount',
            'refundPayment.creditNoteId as returnedCreditId',
          )
          .castTo<RefundLink[]>();
        for (const claim of claims) {
          if (!refundClaims.has(claim.recordId))
            refundClaims.set(claim.recordId, []);
          refundClaims.get(claim.recordId).push(claim);
        }
      } catch (error) {
        // Tenants awaiting the refund migration can still view their invoices.
        if (!isMissingChannelSchema(error)) throw error;
        result.canRefund = false;
        undoAbility = undefined;
      }
    }
    result.records = await this.projection.projectRecords(
      store,
      connector,
      context,
      rows,
      refundClaims,
      undoAbility,
    );
    return result;
  }
}
