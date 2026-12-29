import type { ChannelCapabilities } from '../ChannelCapabilities';
import type { ChannelConnector } from '../ChannelConnector';
import {
  fingerprint,
  type ChannelContext,
  type OrderSnapshot,
} from '../ChannelOrderPreview';
import type { SalesChannel } from '../models/SalesChannel';
import type { SalesChannelRecord } from '../models/SalesChannelRecord';
import type { SalesChannelRefund } from '../models/SalesChannelRefund';

/** Classifies an unposted, included order identically in the register and at approval. */
export function orderPostingStatus(
  connector: Pick<ChannelConnector, 'isWaiting'>,
  sourceStatus: string,
  issues: readonly string[],
): 'waiting' | 'review' | 'ready' {
  if (connector.isWaiting(sourceStatus)) return 'waiting';
  return issues.length ? 'review' : 'ready';
}

/**
 * Bind the review to the store, settings and exact generation of sale and refund documents.
 */
export function revision(
  store: SalesChannel,
  record: SalesChannelRecord,
  context: Pick<ChannelContext, 'currency' | 'timezone'>,
  claims: Pick<
    SalesChannelRefund,
    'refundId' | 'creditNoteId' | 'refundPaymentId'
  >[] = [],
): string {
  return fingerprint(
    store.id,
    store.version,
    store.previewId,
    record.id,
    record.snapshot,
    !!record.excluded,
    record.decisionVersion,
    record.invoiceId,
    record.paymentId,
    record.paymentClaim,
    record.postedHash,
    claims.map(
      /**
       * Both register and command queries return claims in primary-key order.
       */
      (claim) => [claim.refundId, claim.creditNoteId, claim.refundPaymentId],
    ),
    context.currency,
    context.timezone,
  );
}

/**
 * The original payment claim still prevents duplicate imports after either document is deleted.
 */
export function isPosted(row: SalesChannelRecord): boolean {
  return !!(row.paymentClaim || row.invoiceId || row.paymentId);
}

/**
 * Identifies the posted sales whose refund claims must be checked.
 */
export function postedRecordIds(rows: readonly SalesChannelRecord[]): number[] {
  return rows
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
}

/**
 * Groups claims by order while preserving the order used to calculate each revision.
 */
export function groupRefundClaims(
  claims: readonly SalesChannelRefund[],
): Map<number, SalesChannelRefund[]> {
  const grouped = new Map<number, SalesChannelRefund[]>();
  for (const claim of claims) {
    const recordClaims = grouped.get(claim.recordId);
    if (recordClaims) recordClaims.push(claim);
    else grouped.set(claim.recordId, [claim]);
  }
  return grouped;
}

/**
 * Apply current connector support and store preferences without rewriting the saved evidence.
 */
export function reviewedOrder(
  store: SalesChannel,
  row: SalesChannelRecord,
  capabilities: ChannelCapabilities,
): OrderSnapshot {
  const order: OrderSnapshot = JSON.parse(row.snapshot);
  // Only unposted orders on an opted-in store can override the shared mapping.
  if (
    !capabilities.customerTracking ||
    !store.customerTrackingEnabled ||
    isPosted(row)
  )
    delete order.customerId;
  if (!capabilities.refunds && (order.refundTotal || order.refunds?.length))
    order.issues.push('This channel does not support refunds.');
  return order;
}
