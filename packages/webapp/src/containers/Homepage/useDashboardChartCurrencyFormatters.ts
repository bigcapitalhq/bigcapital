import { useMemo } from 'react';
import {
  createCompactCurrencyFormatter,
  formatDashboardAmount,
} from './dashboardFormat';

export function useDashboardChartCurrencyFormatters(
  currencyCode: string | undefined,
  locale: string,
) {
  return useMemo(
    () => ({
      formatAmount: (amount: number) =>
        formatDashboardAmount(amount, currencyCode),
      formatCompactAmount:
        currencyCode === undefined
          ? formatDashboardAmount
          : createCompactCurrencyFormatter(currencyCode, locale),
    }),
    [currencyCode, locale],
  );
}
