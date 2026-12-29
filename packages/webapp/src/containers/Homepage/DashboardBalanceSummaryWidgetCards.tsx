import { SHOW_PAYABLES_SUMMARY, SHOW_RECEIVABLES_SUMMARY } from './_constants';
import { BalanceSummaryWidgetCard } from './BalanceSummaryWidgetCard/BalanceSummaryWidgetCard';
import { payables, receivables } from './dashboardData';
import { useDashboardBalanceSummaries } from './queries/useDashboardBalanceSummaries';

export function DashboardBalanceSummaryWidgetCards() {
  const summaries = useDashboardBalanceSummaries();

  return (
    <>
      {SHOW_RECEIVABLES_SUMMARY && (
        <BalanceSummaryWidgetCard
          config={receivables}
          summary={summaries.receivables}
        />
      )}
      {SHOW_PAYABLES_SUMMARY && (
        <BalanceSummaryWidgetCard
          config={payables}
          summary={summaries.payables}
        />
      )}
    </>
  );
}
