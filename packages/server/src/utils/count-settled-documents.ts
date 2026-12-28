import { entriesAmountDiff } from './entries-amount-diff';

/** Counts outstanding documents covered by the net increase in their payment allocation. */
export function countSettledDocuments<K extends 'invoiceId' | 'billId'>(
  documents: readonly { id: number; dueAmount: number }[],
  entries: readonly ({ paymentAmount: number } & Record<K, number>)[],
  previous: readonly ({ paymentAmount: number } & Record<K, number>)[],
  key: K,
): number {
  const changes = entriesAmountDiff(entries, previous, 'paymentAmount', key);
  const outstanding = new Map<number, number>();
  for (const document of documents)
    outstanding.set(document.id, document.dueAmount);
  let settled = 0;
  for (const change of changes) {
    const due = outstanding.get(Number(change[key]));
    const increase = Number(change.paymentAmount);
    if (!due || due <= 0 || increase <= 0) continue;
    // Allow for floating-point subtraction when editing an existing allocation.
    if (
      increase >= due ||
      due - increase <= Number.EPSILON * Math.max(1, due) * 4
    )
      settled++;
  }
  return settled;
}
