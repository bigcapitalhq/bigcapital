import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import { useHistory } from 'react-router-dom';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { BalanceSummary } from './BalanceSummary';
import styles from './BalanceSummaryWidgetCard.module.css';
import type { DashboardBalanceSummaryResponse } from '@bigcapital/sdk-ts';
import type { ReactNode } from 'react';
import { Icon } from '@/components/Icon';

export interface BalanceSummaryWidgetAction {
  label: string;
  to: string;
}

export interface BalanceSummaryWidgetCardViewProps {
  title: string;
  subtitle?: string;
  actionsLabel: string;
  actions: readonly BalanceSummaryWidgetAction[];
  balance?: DashboardBalanceSummaryResponse;
  statusLabel?: string;
  descriptionLabel: string;
  notYetDueLabel: string;
  overdueLabel: string;
  overdueStatusLabel: ReactNode;
  showSensitiveData: boolean;
}

/**
 * Pure balance summary widget card: renders the given balance state without
 * fetching data or depending on query state.
 */
export function BalanceSummaryWidgetCardView({
  title,
  subtitle,
  actionsLabel,
  actions,
  balance,
  statusLabel,
  descriptionLabel,
  notYetDueLabel,
  overdueLabel,
  overdueStatusLabel,
  showSensitiveData,
}: BalanceSummaryWidgetCardViewProps) {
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
      {balance ? (
        <BalanceSummary
          balance={balance}
          descriptionLabel={descriptionLabel}
          notYetDueLabel={notYetDueLabel}
          overdueLabel={overdueLabel}
          overdueStatusLabel={overdueStatusLabel}
          showSensitiveData={showSensitiveData}
        />
      ) : (
        <p className={styles.status} role="status">
          {statusLabel}
        </p>
      )}
    </DashboardWidgetCard>
  );
}
