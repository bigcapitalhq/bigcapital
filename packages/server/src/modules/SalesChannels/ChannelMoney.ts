import { Currencies } from '@/utils/currencies';

// WooCommerce applies one precision to a whole page, even when currencies differ.
export const sourceDecimals = Math.max(
  ...Object.values(Currencies).map(
    /** Include every currency Bigcapital can display in a single scan. */
    (currency) => currency.decimal_digits,
  ),
);

// The native balance, payment and general ledger columns are DECIMAL(13,3).
export const ledgerDecimals = 3;

/** Uses the same minor units as Bigcapital, including zero-decimal currencies. */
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
