import type { Ability } from '@casl/ability';
import { ConflictException } from '@nestjs/common';
import { Transformer } from '@/modules/Transformer/Transformer';
import type { ChannelConnector, ChannelRules } from '../ChannelConnector';
import type { ChannelContext, OrderSnapshot } from '../ChannelOrderPreview';
import { canPost } from '../ChannelPayments';
import {
  canRefund,
  matchesRefundDocuments,
  validateRefunds,
} from '../ChannelRefunds';
import type { SalesChannel } from '../models/SalesChannel';
import type { SalesChannelRecord } from '../models/SalesChannelRecord';
import type { SalesChannelRefund } from '../models/SalesChannelRefund';
import type {
  ChannelRecordDto,
  ChannelRefundDto,
  SalesChannelDto,
} from '../SalesChannel.dto';
import { revision } from '../utils/ChannelRecordReview.utils';
import { savedMappings } from '../utils/ChannelSettings.utils';
import { undoAvailability } from '../utils/ChannelUndo.utils';

interface SalesChannelInput {
  store?: SalesChannel;
  connector: ChannelConnector;
  ability: Ability;
  currency: string;
  refundsAvailable: boolean;
}

interface ChannelRecordInput {
  store: SalesChannel;
  row: SalesChannelRecord;
  snapshot: OrderSnapshot;
  context: ChannelContext;
  status: ChannelRecordDto['status'];
  issues: string[];
  claims: SalesChannelRefund[];
  undoAbility?: Ability;
}

export class SalesChannelTransformer extends Transformer<SalesChannelInput> {
  /**
   * Projects only source amounts and verified document links into the order dialog.
   */
  private static transformRefunds(
    order: OrderSnapshot,
    claims: SalesChannelRefund[],
    issues: string[],
    posted: boolean,
    rules: ChannelRules,
  ): ChannelRefundDto[] | undefined {
    if (!order.refunds?.length && !claims.length) return;
    const refunds = (order.refunds ?? []).map(
      /**
       * Hide private allocations and the user who approved each claim.
       */
      ({ id, date, amount, paid }) => {
        const claim = claims.find(
          /**
           * Match the store refund across all scan windows.
           */
          (entry) => entry.refundId === id,
        );
        if (claim && !matchesRefundDocuments(claim, amount)) {
          issues.push(
            'The linked credit or payment for refund #' +
              id +
              ' changed or was removed. Review the original documents.',
          );
        }
        return {
          id,
          date,
          amount,
          paid,
          creditNoteId: claim?.creditNoteId,
          refundPaymentId: claim?.refundPaymentId ?? undefined,
        };
      },
    );
    if (posted && !issues.length) {
      try {
        validateRefunds(order, claims, rules);
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
        issues.push(error.message);
      }
    }
    return refunds;
  }

  /**
   * Maps the reviewed order and its linked documents to the public register entry.
   */
  static transformRecord({
    store,
    row,
    snapshot,
    context,
    status,
    issues,
    claims,
    undoAbility,
  }: ChannelRecordInput): ChannelRecordDto {
    const refunds = SalesChannelTransformer.transformRefunds(
      snapshot,
      claims,
      issues,
      status === 'posted',
      context.rules,
    );
    // A pending store refund has no local documents to undo. Only integrity issues block Undo.
    const blockedReason = issues[0];
    if (
      status === 'posted' &&
      !blockedReason &&
      refunds?.some(
        /**
         * A manual credit may legitimately have no payment yet.
         */
        (entry) =>
          !entry.creditNoteId || (entry.paid && !entry.refundPaymentId),
      )
    )
      issues.push(
        'Refund sync is pending. Check the original documents and retry.',
      );
    return {
      id: row.id,
      customerId: snapshot.customerId,
      orderId: snapshot.orderId,
      number: snapshot.number,
      sourceStatus: snapshot.sourceStatus,
      date: snapshot.date,
      currency: snapshot.currency,
      total: snapshot.total,
      tax: snapshot.tax,
      refundTotal: snapshot.refundTotal,
      refunds,
      method: snapshot.method,
      transactionId: snapshot.transactionId,
      lines: snapshot.lines,
      status,
      issues,
      revision: revision(store, row, context, claims),
      ...(status === 'posted' &&
        undoAbility &&
        undoAvailability(undoAbility, store, row, claims, blockedReason)),
      invoiceId: row.invoiceId ?? undefined,
      paymentId: row.paymentId ?? undefined,
    };
  }

  /**
   * Presents the channel settings without exposing store credentials or order details.
   */
  transform = ({
    store,
    connector,
    ability,
    currency,
    refundsAvailable,
  }: SalesChannelInput): SalesChannelDto => ({
    ...connector.settings(),
    id: store?.id,
    canPost: canPost(ability),
    canRefund:
      connector.capabilities.refunds && refundsAvailable && canRefund(ability),
    currency,
    status: store?.status ?? 'disconnected',
    name: store?.name ?? '',
    storeUrl: store?.storeUrl ?? '',
    version: store?.version ?? 0,
    webhooksEnabled: connector.capabilities.webhooks && !!store?.webhookRoute,
    stockSyncEnabled:
      connector.capabilities.stockSync && store?.stockSyncVersion != null,
    autoPostEnabled:
      connector.capabilities.automaticPosting && !!store?.autoPostBy,
    productTrackingEnabled:
      connector.capabilities.productTracking && !!store?.productTrackingEnabled,
    customerTrackingEnabled:
      connector.capabilities.customerTracking &&
      !!store?.customerTrackingEnabled,
    transactionStartDate: store?.transactionStartDate ?? undefined,
    ordersChanged: !!store?.pendingWebhook,
    lastSyncAt: store?.lastSyncAt?.toISOString(),
    mappings: savedMappings(store),
  });
}
