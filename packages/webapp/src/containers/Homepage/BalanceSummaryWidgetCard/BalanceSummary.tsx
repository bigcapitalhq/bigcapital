import { DashboardMoney } from '../DashboardSensitiveData';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { BalanceDistribution } from './BalanceDistribution';
import styles from './BalanceSummaryWidgetCard.module.css';
import type { DashboardBalanceSummaryResponse } from '@bigcapital/sdk-ts';
import type { ReactNode } from 'react';
import { formattedAmount } from '@/utils';

interface BalanceSummaryProps {
  balance: DashboardBalanceSummaryResponse;
  descriptionLabel: string;
  overdueStatusLabel: ReactNode;
  notYetDueLabel: string;
  overdueLabel: string;
  showSensitiveData: boolean;
}

export function BalanceSummary({
  balance,
  descriptionLabel,
  overdueStatusLabel,
  notYetDueLabel,
  overdueLabel,
  showSensitiveData,
}: BalanceSummaryProps) {
  const { total, notYetDue, overdue, currencyCode } = balance;
  const format = (amount: number) => formattedAmount(amount, currencyCode);

  return (
    <>
      <p className={styles.total}>
        <span className={cardStyles.amount}>
          <DashboardMoney
            amount={total}
            visible={showSensitiveData}
            format={format}
          />
        </span>
      </p>
      <div className={styles.caption}>
        <span>{descriptionLabel}</span>
        <span className={styles.percentage}>{overdueStatusLabel}</span>
      </div>
      <div className={styles.distribution} aria-hidden="true">
        {showSensitiveData && total > 0 ? (
          <BalanceDistribution
            notYetDue={notYetDue}
            overdue={overdue}
            total={total}
          />
        ) : null}
      </div>
      <dl className={styles.breakdown}>
        <div className={styles.balance}>
          <dt className={styles.notDue}>{notYetDueLabel}</dt>
          <dd>
            <DashboardMoney
              amount={notYetDue}
              visible={showSensitiveData}
              format={format}
            />
          </dd>
        </div>
        <div className={styles.balance}>
          <dt className={styles.overdue}>{overdueLabel}</dt>
          <dd>
            <DashboardMoney
              amount={overdue}
              visible={showSensitiveData}
              format={format}
            />
          </dd>
        </div>
      </dl>
    </>
  );
}
