import { formattedAmount } from '@/utils';

export function formatDashboardAmount(amount) {
  return formattedAmount(amount, 'USD');
}

export const formatWholeDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
}).format;

export const chartTick = {
  fill: 'var(--homepage-muted)',
  fontSize: 10,
};

export const chartAxis = { stroke: 'var(--homepage-divider)' };
