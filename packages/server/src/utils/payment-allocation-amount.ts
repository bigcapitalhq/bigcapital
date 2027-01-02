import { ServiceError } from '@/modules/Items/ServiceError';

const SCALE = 1000;
const MAX_UNITS = 9_999_999_999_999;

/** Limit accumulated floating-point noise to 1% of the smallest stored unit. */
function allocationTolerance(value: number, count: number): number {
  return Math.min(value * Number.EPSILON * (count + 2), 0.01 / SCALE);
}

/** Project a non-negative amount onto the DECIMAL(13, 3) column for comparison. */
function paymentUnits(
  value: number,
  errorType: string,
  subtractionNoise = 0,
): number {
  if (!Number.isFinite(value) || value < 0 || value > MAX_UNITS / SCALE) {
    throw new ServiceError(errorType);
  }

  // Compare with the decimal midpoint before rounding. Multiplying 0.5005
  // by 1000, for example, produces a value just below 500.5.
  const lower = Math.floor(value * SCALE);
  const units = value >= (lower + 0.5) / SCALE ? lower + 1 : lower;
  if (value > subtractionNoise && units === 0) {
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
  // The forms subtract each line from the payment. A small remainder can
  // carry rounding errors from all previous subtractions.
  let total = 0;
  let allocatedUnits = 0;
  for (const entry of entries) {
    allocatedUnits += paymentUnits(
      entry.paymentAmount,
      errorType,
      allocationTolerance(total, entries.length),
    );
    if (allocatedUnits > MAX_UNITS) {
      throw new ServiceError(errorType);
    }
    total += entry.paymentAmount;
  }

  const paid = amount ?? total;
  const paidUnits = paymentUnits(paid, errorType);
  const tolerance = allocationTolerance(Math.max(paid, total), entries.length);

  if (amount == null && paidUnits !== allocatedUnits) {
    // Each line is stored independently. Derive the header from those lines.
    return allocatedUnits / SCALE;
  }

  // Neither the original entries nor their stored values may exceed the header.
  if (total - paid > tolerance || allocatedUnits > paidUnits) {
    throw new ServiceError(errorType);
  }

  const stored = paidUnits / SCALE;
  if (Math.abs(paid - stored) <= tolerance) {
    return stored;
  }

  // A percentage discount can produce an exact balance such as 9.9495.
  // Preserve it for full payments without silently rounding a separate surplus.
  if (Math.abs(paid - total) > tolerance) {
    throw new ServiceError(errorType);
  }
  return paid;
}
