import { Currencies } from '@/utils/currencies';

// The native balance, payment and general ledger columns are DECIMAL(13,3).
export const ledgerDecimals = 3;

/**
 * Uses the same minor units as Bigcapital, including zero-decimal currencies.
 */
export function currencyDecimals(code: string): number | undefined {
  if (!/^[A-Z]{3}$/.test(code)) return undefined;
  return (
    Currencies[code]?.decimal_digits ??
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
    }).resolvedOptions().maximumFractionDigits
  );
}
