import classNames from 'classnames';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { netProfitChartHeight } from './NetProfitChart';
import styles from './NetProfitWidgetCard.module.css';
import type { NetProfitWidgetAction } from './NetProfitWidgetCardView';
import '@/style/components/Skeleton.scss';

interface NetProfitWidgetCardSkeletonProps {
  label: string;
  title: string;
  actionsLabel: string;
  actions: readonly NetProfitWidgetAction[];
  comparisonLabel: string;
}

/**
 * Pure skeleton placeholder for the net profit widget card: labels stay
 * visible while the fetched amounts render as skeleton bars.
 */
export function NetProfitWidgetCardSkeleton({
  label,
  title,
  actionsLabel,
  actions,
  comparisonLabel,
}: NetProfitWidgetCardSkeletonProps) {
  return (
    <DashboardWidgetCard
      title={title}
      actions={
        <DashboardWidgetCardActionsPopover
          label={actionsLabel}
          actions={actions}
        />
      }
    >
      <div className={styles.comparison}>
        <span className={styles.profitAmount}>
          <span
            className={classNames('skeleton', styles.skeletonAmount)}
            aria-hidden="true"
          />
        </span>
        <span className={styles.previousAmount}>
          <span
            className={classNames('skeleton', styles.skeletonPreviousAmount)}
            aria-hidden="true"
          />
          {` ${comparisonLabel}`}
        </span>
      </div>
      <div className={styles.chart} role="status" aria-label={label}>
        <span
          className={classNames('skeleton', styles.skeletonChart)}
          style={{ blockSize: netProfitChartHeight }}
          aria-hidden="true"
        />
      </div>
    </DashboardWidgetCard>
  );
}
