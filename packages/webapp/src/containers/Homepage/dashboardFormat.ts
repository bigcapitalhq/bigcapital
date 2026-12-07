import { formattedAmount } from '@/utils';

export type DashboardAmountFormatter = (amount: number) => string;

export function formatDashboardAmount(
  amount: number | null | undefined,
  currencyCode = 'USD',
): string {
  return formattedAmount(amount, currencyCode);
}

export function createCompactCurrencyFormatter(
  currencyCode: string,
  locale = 'en-US',
) {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format;
}

export function createWholeDollarFormatter(locale: string) {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format;
}

export const chartTick = {
  fill: 'var(--homepage-muted)',
  fontSize: 10,
};

export const chartAxis = { stroke: 'var(--homepage-divider)' };

export const chartMargin = { top: 10, right: 1, bottom: 0, left: 0 };
