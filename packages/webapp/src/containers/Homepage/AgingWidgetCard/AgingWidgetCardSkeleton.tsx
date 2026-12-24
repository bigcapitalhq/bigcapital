import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import classNames from 'classnames';
import { useHistory } from 'react-router-dom';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import styles from './AgingWidgetCard.module.css';
import type { AgingWidgetAction } from './AgingWidgetCardView';
import { Icon } from '@/components/Icon';
import '@/style/components/Skeleton.scss';

interface AgingWidgetCardSkeletonProps {
  label: string;
  title: string;
  actionsLabel: string;
  actions: readonly AgingWidgetAction[];
  overdueStatusLabel: string;
  daysOverdueLabel: string;
  balanceLabel: string;
  bucketLabels: readonly string[];
}

/**
 * Pure skeleton placeholder for the aging widget card: labels stay visible
 * while the fetched amounts render as skeleton bars.
 */
export function AgingWidgetCardSkeleton({
  label,
  title,
  actionsLabel,
  actions,
  overdueStatusLabel,
  daysOverdueLabel,
  balanceLabel,
  bucketLabels,
}: AgingWidgetCardSkeletonProps) {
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
              {actions.map(({ label: actionLabel, to }) => (
                <MenuItem
                  key={to}
                  text={actionLabel}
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
          <span
            className={classNames('skeleton', styles.skeletonTotal)}
            aria-hidden="true"
          />
        </span>
        <span className={styles.overdue}>
          <span
            className={classNames('skeleton', styles.skeletonOverdue)}
            aria-hidden="true"
          />{' '}
          {overdueStatusLabel}
        </span>
      </div>
      <div className={styles.columnLabels}>
        <span>{daysOverdueLabel}</span>
        <span>{balanceLabel}</span>
      </div>
      <div className={styles.breakdown} role="status" aria-label={label}>
        <ul className={styles.rows}>
          {bucketLabels.map((bucketLabel) => (
            <li className={styles.row} key={bucketLabel}>
              <span>{bucketLabel}</span>
              <span className={styles.rowAmount}>
                <span
                  className={classNames('skeleton', styles.skeletonAmount)}
                  aria-hidden="true"
                />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </DashboardWidgetCard>
  );
}
