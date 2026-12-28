import {
  fingerprint,
  type ChannelContext,
  type OrderSnapshot,
} from '../ChannelOrderPreview';
import type { SalesChannel } from '../models/SalesChannel';
import type { SalesChannelRecord } from '../models/SalesChannelRecord';
import type { SalesChannelRefund } from '../models/SalesChannelRefund';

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
 * Only unposted orders on an opted-in store can override the shared mapping.
 */
export function reviewedOrder(
  store: SalesChannel,
  row: SalesChannelRecord,
): OrderSnapshot {
  const order: OrderSnapshot = JSON.parse(row.snapshot);
  if (!store.customerTrackingEnabled || isPosted(row)) delete order.customerId;
  return order;
}
