import { formattedAmount } from '@/utils';

export type DashboardAmountFormatter = (amount: number) => string;

export function formatDashboardAmount(
  amount: number | null | undefined,
  currencyCode = 'USD',
): string {
  return formattedAmount(amount, currencyCode);
}

export function createCompactCurrencyFormatter(currencyCode: string) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currencyCode,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format;
}

export const formatWholeDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
}).format;

export const formatChartMonth = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
}).format;

export const chartTick = {
  fill: 'var(--homepage-muted)',
  fontSize: 10,
};

export const chartAxis = { stroke: 'var(--homepage-divider)' };

export const chartMargin = { top: 10, right: 1, bottom: 0, left: 0 };
