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
import { HiddenDashboardChart } from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { CashFlowChart, cashFlowChartHeight } from './CashFlowChart';
import { CashFlowMetrics } from './CashFlowMetrics';
import styles from './CashFlowWidgetCard.module.css';
import type { DashboardAmountFormatter } from '../dashboardFormat';
import type { DashboardCashFlowResponse } from '@bigcapital/sdk-ts';
import { Icon } from '@/components/Icon';

export interface CashFlowWidgetAction {
  label: string;
  to: string;
}

export interface CashFlowWidgetCardViewProps {
  title: string;
  subtitle?: string;
  actionsLabel: string;
  actions: readonly CashFlowWidgetAction[];
  cashFlow?: DashboardCashFlowResponse;
  statusLabel?: string;
  showSensitiveData: boolean;
  chartLabel: string;
  chartSeriesLabel: string;
  formatAmount: DashboardAmountFormatter;
  formatCompactAmount: DashboardAmountFormatter;
  openingBalanceLabel: string;
  cashInLabel: string;
  cashOutLabel: string;
  netChangeLabel: string;
  reportLabel: string;
  reportTo: string;
}

/**
 * Pure cash flow widget card: renders the given cash flow state without
 * fetching data or depending on query state.
 */
export function CashFlowWidgetCardView({
  title,
  subtitle,
  actionsLabel,
  actions,
  cashFlow,
  statusLabel,
  showSensitiveData,
  chartLabel,
  chartSeriesLabel,
  formatAmount,
  formatCompactAmount,
  openingBalanceLabel,
  cashInLabel,
  cashOutLabel,
  netChangeLabel,
  reportLabel,
  reportTo,
}: CashFlowWidgetCardViewProps) {
  const history = useHistory();

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      subtitle={subtitle}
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
      <div className={styles.chartColumn}>
        {cashFlow ? (
          showSensitiveData ? (
            <CashFlowChart
              cashFlow={cashFlow}
              label={chartLabel}
              seriesLabel={chartSeriesLabel}
              formatCompactAmount={formatCompactAmount}
            />
          ) : (
            <HiddenDashboardChart height={cashFlowChartHeight} />
          )
        ) : (
          <p className={styles.status} role="status">
            {statusLabel}
          </p>
        )}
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

      {cashFlow ? (
        <CashFlowMetrics
          cashFlow={cashFlow}
          openingBalanceLabel={openingBalanceLabel}
          cashInLabel={cashInLabel}
          cashOutLabel={cashOutLabel}
          netChangeLabel={netChangeLabel}
          showSensitiveData={showSensitiveData}
          formatAmount={formatAmount}
        />
      ) : null}
    </DashboardWidgetCard>
  );
}
