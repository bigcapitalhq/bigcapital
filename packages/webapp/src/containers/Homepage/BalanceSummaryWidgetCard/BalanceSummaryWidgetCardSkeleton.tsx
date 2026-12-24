import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import classNames from 'classnames';
import { useHistory } from 'react-router-dom';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import styles from './BalanceSummaryWidgetCard.module.css';
import type { BalanceSummaryWidgetAction } from './BalanceSummaryWidgetCardView';
import { Icon } from '@/components/Icon';
import '@/style/components/Skeleton.scss';

interface BalanceSummaryWidgetCardSkeletonProps {
  label: string;
  title: string;
  actionsLabel: string;
  actions: readonly BalanceSummaryWidgetAction[];
  descriptionLabel: string;
  overdueStatusLabel: string;
  notYetDueLabel: string;
  overdueLabel: string;
}

/**
 * Pure skeleton placeholder for the balance summary widget card: labels stay
 * visible while the fetched amounts render as skeleton bars.
 */
export function BalanceSummaryWidgetCardSkeleton({
  label,
  title,
  actionsLabel,
  actions,
  descriptionLabel,
  overdueStatusLabel,
  notYetDueLabel,
  overdueLabel,
}: BalanceSummaryWidgetCardSkeletonProps) {
  const history = useHistory();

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
      <p className={styles.total}>
        <span
          className={classNames('skeleton', styles.skeletonTotal)}
          aria-hidden="true"
        />
      </p>
      <div className={styles.caption}>
        <span>{descriptionLabel}</span>
        <span className={styles.percentage}>
          <span
            className={classNames('skeleton', styles.skeletonPercentage)}
            aria-hidden="true"
          />{' '}
          {overdueStatusLabel}
        </span>
      </div>
      <div className={styles.distribution} aria-hidden="true">
        <span className={classNames('skeleton', styles.skeletonDistribution)} />
      </div>
      <dl className={styles.breakdown} role="status" aria-label={label}>
        <div className={styles.balance}>
          <dt className={styles.notDue}>{notYetDueLabel}</dt>
          <dd>
            <span
              className={classNames('skeleton', styles.skeletonAmount)}
              aria-hidden="true"
            />
          </dd>
        </div>
        <div className={styles.balance}>
          <dt className={styles.overdue}>{overdueLabel}</dt>
          <dd>
            <span
              className={classNames('skeleton', styles.skeletonAmount)}
              aria-hidden="true"
            />
          </dd>
        </div>
      </dl>
    </DashboardWidgetCard>
  );
}
