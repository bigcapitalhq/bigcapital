import {
  Button,
  Classes,
  Menu,
  MenuItem,
  Popover,
  PopupKind,
} from '@blueprintjs/core';
import classNames from 'classnames';
import { Link, useHistory } from 'react-router-dom';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { cashFlowChartHeight } from './CashFlowChart';
import styles from './CashFlowWidgetCard.module.css';
import type { CashFlowWidgetAction } from './CashFlowWidgetCardView';
import { Icon } from '@/components/Icon';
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
  const history = useHistory();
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
