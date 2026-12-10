import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { BalanceSummary } from './BalanceSummary';
import styles from './BalanceSummaryWidgetCard.module.css';
import type { DashboardBalanceSummaryResponse } from '@bigcapital/sdk-ts';
import type { ReactNode } from 'react';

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
  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      subtitle={subtitle}
      actions={
        <DashboardWidgetCardActionsPopover
          label={actionsLabel}
          actions={actions}
        />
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
