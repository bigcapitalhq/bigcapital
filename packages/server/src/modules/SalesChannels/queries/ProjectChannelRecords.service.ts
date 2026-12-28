import type { Ability } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { ChannelCustomerService } from '../ChannelCustomer.service';
import {
  matchesPostedSale,
  planOrder,
  type ChannelContext,
  type OrderSnapshot,
} from '../ChannelOrderPreview';
import { resolvePayment } from '../ChannelPayments';
import { ChannelPostingService } from '../ChannelPosting.service';
import { ChannelProductService } from '../ChannelProduct.service';
import {
  isPosted,
  orderPostingStatus,
  reviewedOrder,
} from '../utils/ChannelRecordReview.utils';
import type { SalesChannel } from '../models/SalesChannel';
import { SalesChannelRecord } from '../models/SalesChannelRecord';
import type { SalesChannelRefund } from '../models/SalesChannelRefund';
import type { ChannelRecordDto } from '../SalesChannel.dto';
import { SalesChannelTransformer } from './SalesChannel.transformer';

@Injectable()
export class ProjectChannelRecordsService {
  /**
   * Checks payment references and tracked customers and products in the active workspace.
   */
  constructor(
    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,

    private readonly posting: ChannelPostingService,
    private readonly products: ChannelProductService,
    private readonly customers: ChannelCustomerService,
  ) {}

  /**
   * Use the register's readiness checks for both manual and automatic posting.
   */
  async projectRecords(
    store: SalesChannel,
    connector: ChannelConnector,
    context: ChannelContext,
    rows: SalesChannelRecord[],
    refundClaims = new Map<number, SalesChannelRefund[]>(),
    undoAbility?: Ability,
    duplicates = new Set<string>(),
  ): Promise<ChannelRecordDto[]> {
    const records: ChannelRecordDto[] = [];
    const references: string[] = [];
    const claims: string[] = [];
    const snapshots: OrderSnapshot[] = [];
    // A matching payment may have arrived in a different sync batch.
    const transactions = new Set<string>();
    for (const row of rows) {
      const snapshot = reviewedOrder(store, row, connector.capabilities);
      snapshots.push(snapshot);
      if (snapshot.transactionId && transactions.has(snapshot.transactionId))
        duplicates.add(snapshot.transactionId);
      transactions.add(snapshot.transactionId);
      if (isPosted(row)) continue;
      const reference = connector.invoiceReference(store.id, row.orderId);
      const transaction = resolvePayment(
        snapshot,
        reference,
        connector.rules,
      ).reference;
      references.push(reference);
      if (transaction) {
        references.push(transaction);
        claims.push(connector.transactionClaim(transaction));
      }
    }
    if (store.customerTrackingEnabled)
      await this.customers.checkAvailability(snapshots, context.currency);
    if (store.productTrackingEnabled && references.length)
      context.productItems = await this.products.linkedItems(
        store.id,
        snapshots,
        'preview',
      );
    const existing = await this.posting.findDuplicateReferences(references);
    const claimed = new Set<string>();
    if (claims.length) {
      const matches = await this.salesChannelRecordModel()
        .query()
        .whereIn('paymentClaim', claims)
        .select('paymentClaim');
      for (const match of matches) claimed.add(match.paymentClaim);
    }
    for (const [index, row] of rows.entries()) {
      const snapshot = snapshots[index];
      if (duplicates.has(snapshot.transactionId)) {
        const issue = 'Multiple orders share the same payment reference.';
        if (!snapshot.issues.includes(issue)) snapshot.issues.push(issue);
      }
      const reference = connector.invoiceReference(store.id, row.orderId);
      const transaction = resolvePayment(
        snapshot,
        reference,
        connector.rules,
      ).reference;
      const duplicate =
        existing.has(reference) ||
        existing.has(transaction) ||
        claimed.has(connector.transactionClaim(transaction));
      records.push(
        this.present(
          store,
          row,
          snapshot,
          context,
          duplicate,
          connector,
          refundClaims.get(row.id) ?? [],
          undoAbility,
        ),
      );
    }
    return records;
  }

  /**
   * Keeps later refunds and financial edits visible without making the sale importable again.
   */
  private present(
    store: SalesChannel,
    row: SalesChannelRecord,
    snapshot: OrderSnapshot,
    context: ChannelContext,
    duplicate: boolean,
    connector: ChannelConnector,
    claims: SalesChannelRefund[],
    undoAbility?: Ability,
  ): ChannelRecordDto {
    let issues = [...snapshot.issues];
    let status: ChannelRecordDto['status'];
    const reference = connector.invoiceReference(store.id, row.orderId);
    if (isPosted(row)) {
      status = 'posted';
      if (!matchesPostedSale(snapshot, row.postedHash))
        issues.push(
          'The source has changed since posting. Review the linked invoice and payment.',
        );
      else if (
        !row.invoice?.deliveredAt ||
        row.invoice.referenceNo !== reference ||
        !row.payment ||
        row.payment.referenceNo !==
          resolvePayment(snapshot, reference, connector.rules).reference ||
        row.invoice.paymentAmount !== snapshot.total ||
        row.payment.amount !== snapshot.total ||
        row.allocation?.paymentAmount !== snapshot.total
      )
        issues.push(
          'The linked invoice or payment has changed or is missing. Check the original posting before making adjustments.',
        );
    } else if (row.excluded) {
      status = 'excluded';
    } else {
      issues = planOrder(snapshot, context, reference).issues;
      if (duplicate)
        issues.push(
          'An invoice, receipt or payment reference may already be in use.',
        );
      status = orderPostingStatus(connector, snapshot.sourceStatus, issues);
    }
    return SalesChannelTransformer.transformRecord({
      store,
      row,
      snapshot,
      context,
      status,
      issues,
      claims,
      undoAbility,
    });
  }
}
