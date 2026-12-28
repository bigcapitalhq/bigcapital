import type { ChannelRules } from '../ChannelConnector';
import type {
  ChannelRecordDto,
  ChannelRecordsQueryDto,
  SalesChannelRecordsDto,
} from '../SalesChannel.dto';

/** Includes later changes and unconfirmed returns on posted orders in Needs review. */
function needsReview(order: ChannelRecordDto): boolean {
  return (
    order.status === 'review' ||
    (order.status === 'posted' &&
      (order.issues.length > 0 ||
        !!order.refunds?.some(
          /** A manual return stays in review until the payment is recorded. */
          (refund) => !refund.refundPaymentId,
        )))
  );
}

/** Searches the visible payment label as well as provider identifiers and live issues. */
function matchesSearch(
  order: ChannelRecordDto,
  term: string,
  rules: ChannelRules,
): boolean {
  const payment = rules.paymentMethods.get(order.method);
  return [
    order.number,
    order.method,
    payment?.label,
    ...(payment?.searchAliases ?? []),
    order.transactionId,
    order.sourceStatus,
    ...order.issues,
  ]
    .join(' ')
    .toLowerCase()
    .includes(term);
}

// Follow the labels in the register, with changed postings immediately after ordinary postings.
const statusOrder = [
  'waiting',
  'excluded',
  'review',
  'posted',
  'postedReview',
  'ready',
];

/**
 * Counts all matches while retaining only the rows that can contribute to the requested page.
 */
export async function reviewedPage(
  query: ChannelRecordsQueryDto,
  rules: ChannelRules,
  load: (offset: number, limit: number) => Promise<ChannelRecordDto[]>,
): Promise<SalesChannelRecordsDto> {
  const { page, pageSize, status, sortBy, sortOrder } = query;
  const term = query.search?.trim().toLowerCase();
  const start = (page - 1) * pageSize;
  const end = start + pageSize;
  const data: ChannelRecordDto[] = [];
  const groups = new Map<string, ChannelRecordDto[]>();
  const batchSize = 250;
  let total = 0;
  for (let offset = 0; ; offset += batchSize) {
    const batch = await load(offset, batchSize);
    for (const order of batch) {
      if (
        status &&
        status !== 'all' &&
        order.status !== status &&
        !(status === 'review' && needsReview(order))
      )
        continue;
      if (term && !matchesSearch(order, term, rules)) continue;
      total++;
      if (sortBy !== 'status') {
        if (total > start && total <= end) data.push(order);
        continue;
      }
      // Each status may be the first nonempty group until the final batch is reviewed.
      const key =
        order.status === 'posted' && needsReview(order)
          ? 'postedReview'
          : order.status;
      const group = groups.get(key) ?? [];
      if (group.length < end) group.push(order);
      groups.set(key, group);
    }
    if (batch.length < batchSize) break;
  }

  const pagination = { total, page, pageSize };
  if (sortBy !== 'status') return { data, pagination };
  const keys = sortOrder === 'desc' ? [...statusOrder].reverse() : statusOrder;
  const sorted = keys.flatMap(
    /** Keep the newest records first for ties within each status. */
    (key) => groups.get(key) ?? [],
  );
  return { data: sorted.slice(start, end), pagination };
}
