import { formattedAmount } from '@/utils';

export function formatDashboardAmount(amount, currencyCode = 'USD') {
  return formattedAmount(amount, currencyCode);
}

export function createCompactCurrencyFormatter(currencyCode) {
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
