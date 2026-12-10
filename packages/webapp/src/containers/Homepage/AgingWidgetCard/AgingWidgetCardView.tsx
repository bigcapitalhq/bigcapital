import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import { useHistory } from 'react-router-dom';
import { DashboardMoney } from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { AgingChart, type AgingBucket } from './AgingChart';
import styles from './AgingWidgetCard.module.css';
import type { DashboardAmountFormatter } from '../dashboardFormat';
import { Icon } from '@/components/Icon';

export interface AgingWidgetAction {
  label: string;
  to: string;
}

export interface AgingWidgetCardViewProps {
  title: string;
  actionsLabel: string;
  actions: readonly AgingWidgetAction[];
  total: number;
  overdue: number;
  overdueStatusLabel: string;
  daysOverdueLabel: string;
  balanceLabel: string;
  buckets: readonly AgingBucket[];
  showSensitiveData: boolean;
  formatAmount: DashboardAmountFormatter;
}

/**
 * Pure aging widget card: renders the given aging state without fetching
 * data or depending on query state.
 */
export function AgingWidgetCardView({
  title,
  actionsLabel,
  actions,
  total,
  overdue,
  overdueStatusLabel,
  daysOverdueLabel,
  balanceLabel,
  buckets,
  showSensitiveData,
  formatAmount,
}: AgingWidgetCardViewProps) {
  const history = useHistory();

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      actions={
        <Popover
          minimal
          placement="bottom-end"
          popupKind={PopupKind.MENU}
          shouldReturnFocusOnClose
          content={
            <Menu aria-label={actionsLabel}>
              {actions.map(({ label, to }) => (
                <MenuItem
                  key={to}
                  text={label}
                  tagName="button"
                  onClick={() => history.push(to)}
                />
              ))}
            </Menu>
          }
        >
          <Button
            minimal
            small
            className={cardStyles.actionButton}
            aria-label={actionsLabel}
            icon={<Icon icon="more-h-16" iconSize={16} aria-hidden />}
          />
        </Popover>
      }
    >
      <div className={styles.totals}>
        <span className={styles.total}>
          <DashboardMoney amount={total} visible={showSensitiveData} />
        </span>
        <span className={styles.overdue}>
          <DashboardMoney
            amount={overdue}
            visible={showSensitiveData}
            format={formatAmount}
          />{' '}
          {overdueStatusLabel}
        </span>
      </div>
      <div className={styles.columnLabels}>
        <span>{daysOverdueLabel}</span>
        <span>{balanceLabel}</span>
      </div>
      <div className={styles.breakdown}>
        <ul className={styles.rows}>
          {buckets.map(({ label, amount }) => (
            <li className={styles.row} key={label}>
              <span>{label}</span>
              <span className={styles.rowAmount}>
                <DashboardMoney
                  amount={amount}
                  visible={showSensitiveData}
                  format={formatAmount}
                />
              </span>
            </li>
          ))}
        </ul>
        {showSensitiveData ? <AgingChart buckets={buckets} /> : null}
      </div>
    </DashboardWidgetCard>
  );
}
