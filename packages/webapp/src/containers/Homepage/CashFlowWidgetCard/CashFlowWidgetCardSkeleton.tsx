import { Classes } from '@blueprintjs/core';
import classNames from 'classnames';
import { Link } from 'react-router-dom';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { cashFlowChartHeight } from './CashFlowChart';
import styles from './CashFlowWidgetCard.module.css';
import type { CashFlowWidgetAction } from './CashFlowWidgetCardView';
import '@/style/components/Skeleton.scss';

interface CashFlowWidgetCardSkeletonProps {
  label: string;
  title: string;
  actionsLabel: string;
  actions: readonly CashFlowWidgetAction[];
  openingBalanceLabel: string;
  cashInLabel: string;
  cashOutLabel: string;
  netChangeLabel: string;
  reportLabel: string;
  reportTo: string;
}

/**
 * Pure skeleton placeholder for the cash flow widget card: labels stay
 * visible while the fetched amounts render as skeleton bars.
 */
export function CashFlowWidgetCardSkeleton({
  label,
  title,
  actionsLabel,
  actions,
  openingBalanceLabel,
  cashInLabel,
  cashOutLabel,
  netChangeLabel,
  reportLabel,
  reportTo,
}: CashFlowWidgetCardSkeletonProps) {
  const metrics = [
    openingBalanceLabel,
    cashInLabel,
    cashOutLabel,
    netChangeLabel,
  ];

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      subtitle={
        <span
          className={classNames('skeleton', styles.skeletonSubtitle)}
          aria-hidden="true"
        />
      }
      actions={
        <DashboardWidgetCardActionsPopover
          label={actionsLabel}
          actions={actions}
        />
      }
    >
      <div className={styles.chartColumn}>
        <div role="status" aria-label={label}>
          <span
            className={classNames('skeleton', styles.skeletonChart)}
            style={{ blockSize: cashFlowChartHeight }}
            aria-hidden="true"
          />
        </div>
        <Link
          className={classNames(
            styles.reportButton,
            Classes.BUTTON,
            Classes.MINIMAL,
            Classes.SMALL,
          )}
          to={reportTo}
        >
          {reportLabel}
        </Link>
      </div>
      <dl className={styles.metrics}>
        {metrics.map((metricLabel) => (
          <div className={cardStyles.metric} key={metricLabel}>
            <dt>{metricLabel}</dt>
            <dd className={cardStyles.amount}>
              <span
                className={classNames('skeleton', styles.skeletonAmount)}
                aria-hidden="true"
              />
            </dd>
          </div>
        ))}
      </dl>
    </DashboardWidgetCard>
  );
}
