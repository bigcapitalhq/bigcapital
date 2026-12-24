import classNames from 'classnames';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import styles from './BankAccountWidgetCard.module.css';
import '@/style/components/Skeleton.scss';

interface BankAccountWidgetCardSkeletonProps {
  label: string;
  bankBalanceLabel: string;
  bookBalanceLabel: string;
  differenceLabel: string;
}

/**
 * Pure skeleton placeholder for the bank account widget card, shown while
 * the account and its balances are loading.
 */
export function BankAccountWidgetCardSkeleton({
  label,
  bankBalanceLabel,
  bookBalanceLabel,
  differenceLabel,
}: BankAccountWidgetCardSkeletonProps) {
  return (
    <section
      className={cardStyles.card}
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <header className={cardStyles.header}>
        <span
          className={classNames('skeleton', styles.skeletonTitle)}
          aria-hidden="true"
        />
        <span
          className={classNames('skeleton', styles.skeletonSubtitle)}
          aria-hidden="true"
        />
      </header>
      <dl className={styles.balances}>
        {[bankBalanceLabel, bookBalanceLabel].map((metricLabel) => (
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
      <dl className={styles.difference}>
        <dt>{differenceLabel}</dt>
        <dd>
          <span
            className={classNames('skeleton', styles.skeletonValue)}
            aria-hidden="true"
          />
        </dd>
      </dl>
    </section>
  );
}
