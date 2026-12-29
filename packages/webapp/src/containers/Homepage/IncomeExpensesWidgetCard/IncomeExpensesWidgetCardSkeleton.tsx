import classNames from 'classnames';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { incomeExpensesChartHeight } from './IncomeExpensesChart';
import styles from './IncomeExpensesWidgetCard.module.css';
import type { IncomeExpensesWidgetSeriesItem } from './IncomeExpensesWidgetCardView';
import '@/style/components/Skeleton.scss';

interface IncomeExpensesWidgetCardSkeletonProps {
  label: string;
  title: string;
  subtitle?: string;
  series: readonly IncomeExpensesWidgetSeriesItem[];
}

/**
 * Pure skeleton placeholder for the income and expenses widget card: labels
 * stay visible while the fetched amounts render as skeleton bars.
 */
export function IncomeExpensesWidgetCardSkeleton({
  label,
  title,
  subtitle,
  series,
}: IncomeExpensesWidgetCardSkeletonProps) {
  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      subtitle={subtitle}
    >
      <dl className={styles.totals}>
        {series.map(({ key, label: seriesLabel, color }) => (
          <div key={key} className={styles.total}>
            <dt className={styles.seriesLabel}>
              <span
                aria-hidden="true"
                className={styles.swatch}
                style={{ borderColor: color }}
              />
              {seriesLabel}
            </dt>
            <dd>
              <span
                className={classNames('skeleton', styles.skeletonAmount)}
                aria-hidden="true"
              />
            </dd>
          </div>
        ))}
      </dl>
      <div role="status" aria-label={label}>
        <span
          className={classNames('skeleton', styles.skeletonChart)}
          style={{ blockSize: incomeExpensesChartHeight }}
          aria-hidden="true"
        />
      </div>
    </DashboardWidgetCard>
  );
}
