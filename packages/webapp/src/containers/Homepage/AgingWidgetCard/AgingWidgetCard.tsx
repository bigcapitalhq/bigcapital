import intl from 'react-intl-universal';
import { createWholeDollarFormatter } from '../dashboardFormat';
import { useHomepageVisibility } from '../HomepageProvider';
import { AgingWidgetCardSkeleton } from './AgingWidgetCardSkeleton';
import { AgingWidgetCardView } from './AgingWidgetCardView';
import type { AgingBucket } from './AgingChart';
import type { AgingWidgetAction } from './AgingWidgetCardView';
import { useAppIntlContext } from '@/components/AppIntlProvider';

interface AgingWidgetCardProps {
  balance: {
    agingTitleKey: string;
    agingReport: string;
    total: number;
    overdue: number;
    buckets: readonly (Omit<AgingBucket, 'label'> & { labelKey: string })[];
  };
  isLoading?: boolean;
}

export function AgingWidgetCard({
  balance,
  isLoading = false,
}: AgingWidgetCardProps) {
  const { showSensitiveData } = useHomepageVisibility();
  const { currentLocale } = useAppIntlContext();
  const formatAmount = createWholeDollarFormatter(currentLocale);
  const title = intl.get(balance.agingTitleKey);
  const actions: AgingWidgetAction[] = [
    { label: intl.get('homepage.aging.view_summary'), to: balance.agingReport },
  ];
  const buckets = balance.buckets.map(({ labelKey, ...bucket }) => ({
    ...bucket,
    label: intl.get(labelKey),
  }));

  if (isLoading) {
    return (
      <AgingWidgetCardSkeleton
        label={intl.get('homepage.balance.loading')}
        title={title}
        actionsLabel={intl.get('homepage.widget_actions', { title })}
        actions={actions}
        overdueStatusLabel={intl.get('homepage.balance.overdue_status')}
        daysOverdueLabel={intl.get('homepage.aging.days_overdue')}
        balanceLabel={intl.get('balance')}
        bucketLabels={buckets.map(({ label }) => label)}
      />
    );
  }

  return (
    <AgingWidgetCardView
      title={title}
      actionsLabel={intl.get('homepage.widget_actions', { title })}
      actions={actions}
      total={balance.total}
      overdue={balance.overdue}
      overdueStatusLabel={intl.get('homepage.balance.overdue_status')}
      daysOverdueLabel={intl.get('homepage.aging.days_overdue')}
      balanceLabel={intl.get('balance')}
      buckets={buckets}
      showSensitiveData={showSensitiveData}
      formatAmount={formatAmount}
    />
  );
}
