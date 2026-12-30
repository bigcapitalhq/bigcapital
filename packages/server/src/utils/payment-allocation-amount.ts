import { ServiceError } from '@/modules/Items/ServiceError';

const SCALE = 1000;
const MAX_UNITS = 9_999_999_999_999;

/** Convert a DECIMAL(13, 3) amount to integer units without rounding away an excess. */
function paymentUnits(value: number, errorType: string): number {
  const units = Math.round(value * SCALE);
  // Allow arithmetic noise such as 0.1 + 0.2, but never round a tiny payment to zero.
  const tolerance = Math.min(1e-12, Number.EPSILON * Math.abs(value) * 8);
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    units > MAX_UNITS ||
    (value !== 0 && units === 0) ||
    Math.abs(value - units / SCALE) > tolerance
  ) {
    throw new ServiceError(errorType);
  }
  return units;
}

/** Derive an omitted payment amount or verify that it covers all allocations. */
export function resolvePaymentAmount(
  entries: readonly { paymentAmount: number }[],
  amount: number | null | undefined,
  errorType: string,
): number {
  let allocated = 0;
  for (const entry of entries) {
    allocated += paymentUnits(entry.paymentAmount, errorType);
    if (allocated > MAX_UNITS) {
      throw new ServiceError(errorType);
    }
  }

  if (amount == null) {
    return allocated / SCALE;
  }

  // A larger payment can include an unapplied balance.
  const paid = paymentUnits(amount, errorType);
  if (paid < allocated) {
    throw new ServiceError(errorType);
  }
  return paid / SCALE;
}
