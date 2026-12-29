import intl from 'react-intl-universal';
import { HiddenDashboardValue } from '../DashboardSensitiveData';
import { useHomepageVisibility } from '../HomepageProvider';
import { BalanceSummaryWidgetCardSkeleton } from './BalanceSummaryWidgetCardSkeleton';
import { BalanceSummaryWidgetCardView } from './BalanceSummaryWidgetCardView';
import type { BalanceSummaryWidgetAction } from './BalanceSummaryWidgetCardView';
import type { DashboardBalanceSummaryResponse } from '@bigcapital/sdk-ts';
import type { UseQueryResult } from '@tanstack/react-query';

interface BalanceSummaryWidgetCardProps {
  config: {
    summaryTitleKey: string;
    summaryDescriptionKey: string;
    transactions: { labelKey: string; to: string };
  };
  summary?: UseQueryResult<DashboardBalanceSummaryResponse>;
}

export function BalanceSummaryWidgetCard({
  config,
  summary,
}: BalanceSummaryWidgetCardProps) {
  const { showSensitiveData } = useHomepageVisibility();
  const balance = summary?.isSuccess ? summary.data : undefined;
  const title = intl.get(config.summaryTitleKey);
  const overduePercentage =
    balance && balance.total > 0 ? balance.overdue / balance.total : 0;
  const actions: BalanceSummaryWidgetAction[] = [
    {
      label: intl.get(config.transactions.labelKey),
      to: config.transactions.to,
    },
  ];
  const descriptionLabel = intl.get(config.summaryDescriptionKey);
  const notYetDueLabel = intl.get('homepage.balance.not_yet_due');
  const overdueLabel = intl.get('overdue');

  if (!balance && summary?.isPending) {
    return (
      <BalanceSummaryWidgetCardSkeleton
        label={intl.get('homepage.balance.loading')}
        title={title}
        actionsLabel={intl.get('homepage.widget_actions', { title })}
        actions={actions}
        descriptionLabel={descriptionLabel}
        overdueStatusLabel={intl.get('homepage.balance.overdue_status')}
        notYetDueLabel={notYetDueLabel}
        overdueLabel={overdueLabel}
      />
    );
  }

  return (
    <BalanceSummaryWidgetCardView
      title={title}
      subtitle={
        balance
          ? intl.get('homepage.as_of', { date: balance.formattedAsDate })
          : undefined
      }
      actionsLabel={intl.get('homepage.widget_actions', { title })}
      actions={actions}
      balance={balance}
      statusLabel={
        balance
          ? undefined
          : intl.get(
              summary?.isPending
                ? 'homepage.balance.loading'
                : 'homepage.balance.unavailable',
            )
      }
      descriptionLabel={descriptionLabel}
      notYetDueLabel={notYetDueLabel}
      overdueLabel={overdueLabel}
      overdueStatusLabel={
        showSensitiveData ? (
          intl.get('homepage.balance.overdue_percentage', {
            percentage: overduePercentage,
          })
        ) : (
          <>
            <HiddenDashboardValue />{' '}
            {intl.get('homepage.balance.overdue_status')}
          </>
        )
      }
      showSensitiveData={showSensitiveData}
    />
  );
}
