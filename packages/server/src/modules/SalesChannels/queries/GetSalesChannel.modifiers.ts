import { fn, ref, type QueryBuilder } from 'objection';
import type { ChannelRecordsQueryDto } from '../SalesChannel.dto';
import type { SalesChannelRecord } from '../models/SalesChannelRecord';
import type { SalesChannelRefund } from '../models/SalesChannelRefund';

/**
 * Selects the register rows and linked document amounts used to verify each posting.
 */
export function selectRecordColumns(
  query: QueryBuilder<SalesChannelRecord>,
): void {
  query
    .modifyGraph(
      'invoice',
      /** Check the issued invoice and its settled amount. */
      (invoice) =>
        invoice.select('referenceNo', 'deliveredAt', 'paymentAmount'),
    )
    .modifyGraph(
      'payment',
      /** Check the original payment reference and total. */
      (payment) => payment.select('referenceNo', 'amount'),
    )
    .modifyGraph(
      'allocation',
      /** Verify the amount allocated to this invoice. */
      (allocation) => allocation.select('paymentAmount'),
    );
}

/**
 * Selects each refund claim with the amounts and links needed to verify its documents.
 */
export function selectRefundColumns(
  query: QueryBuilder<SalesChannelRefund>,
): void {
  query
    .select(
      'r.recordId',
      'r.refundId',
      'r.creditHash',
      'r.creditNoteId',
      'r.refundPaymentId',
    )
    .modifyGraph(
      'creditNote',
      /** Check the credited, refunded and applied amounts. */
      (credit) => credit.select('amount', 'refundedAmount', 'invoicesAmount'),
    )
    .modifyGraph(
      'refundPayment',
      /** Verify the returned amount against the original credit. */
      (payment) => payment.select('amount', 'creditNoteId'),
    );
}

/**
 * Narrows the register using durable posting and exclusion flags before reviewing orders.
 */
export function filterRecordRows(
  query: QueryBuilder<SalesChannelRecord>,
  { status, selectableOnly }: ChannelRecordsQueryDto,
): void {
  if (
    selectableOnly ||
    status === 'excluded' ||
    status === 'ready' ||
    status === 'waiting'
  ) {
    query
      .whereNull('r.paymentClaim')
      .whereNull('r.invoiceId')
      .whereNull('r.paymentId');
  }
  if (status === 'posted') {
    query.where(
      /** Keep posted claims visible even if their linked documents were removed. */
      (posted) =>
        posted
          .whereNotNull('r.paymentClaim')
          .orWhereNotNull('r.invoiceId')
          .orWhereNotNull('r.paymentId'),
    );
  } else if (status && status !== 'all') {
    query.where('r.excluded', status === 'excluded');
  }
}

/**
 * Orders snapshot fields before pagination and uses the permanent ID to break ties.
 */
export function orderRecordRows(
  query: QueryBuilder<SalesChannelRecord>,
  { sortBy, sortOrder = 'asc' }: ChannelRecordsQueryDto,
): void {
  if (sortBy && sortBy !== 'status') {
    const value = fn(
      'JSON_UNQUOTE',
      fn('JSON_EXTRACT', ref('r.snapshot'), '$.' + sortBy),
    );
    if (sortBy === 'total' || sortBy === 'refundTotal') {
      query.orderBy(fn('ROUND', value, 15), sortOrder);
    } else {
      if (sortBy === 'number')
        query.orderBy(fn('CHAR_LENGTH', value), sortOrder);
      query.orderBy(value, sortOrder);
    }
  }
  query.orderBy('r.id', 'desc');
}
