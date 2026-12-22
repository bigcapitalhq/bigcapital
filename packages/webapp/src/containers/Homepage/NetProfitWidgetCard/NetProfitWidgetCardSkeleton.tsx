import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import classNames from 'classnames';
import { useHistory } from 'react-router-dom';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { netProfitChartHeight } from './NetProfitChart';
import styles from './NetProfitWidgetCard.module.css';
import type { NetProfitWidgetAction } from './NetProfitWidgetCardView';
import { Icon } from '@/components/Icon';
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
  const history = useHistory();

  return (
    <DashboardWidgetCard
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
