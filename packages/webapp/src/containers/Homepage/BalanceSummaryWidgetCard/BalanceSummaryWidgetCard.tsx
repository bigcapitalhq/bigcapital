import intl from 'react-intl-universal';
import { HiddenDashboardValue } from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { useHomepageVisibility } from '../HomepageProvider';
import { BalanceSummary } from './BalanceSummary';
import styles from './BalanceSummaryWidgetCard.module.css';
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

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      subtitle={
        balance
          ? intl.get('homepage.as_of', { date: balance.formattedAsDate })
          : undefined
      }
      actions={
        <DashboardWidgetCardActionsPopover
          label={intl.get('homepage.widget_actions', { title })}
          actions={[
            {
              label: intl.get(config.transactions.labelKey),
              to: config.transactions.to,
            },
          ]}
        />
      }
    >
      {balance ? (
        <BalanceSummary
          balance={balance}
          descriptionLabel={intl.get(config.summaryDescriptionKey)}
          notYetDueLabel={intl.get('homepage.balance.not_yet_due')}
          overdueLabel={intl.get('overdue')}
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
      ) : (
        <p className={styles.status} role="status">
          {summary?.isPending
            ? intl.get('homepage.balance.loading')
            : intl.get('homepage.balance.unavailable')}
        </p>
      )}
    </DashboardWidgetCard>
  );
}
