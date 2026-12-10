import {
  Button,
  Menu,
  MenuItem,
  Popover,
  PopupKind,
  Tooltip,
} from '@blueprintjs/core';
import { useState } from 'react';
import { useHistory } from 'react-router-dom';
import {
  DashboardMoney,
  HiddenDashboardValue,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { BankAccountPicker } from './BankAccountPicker';
import styles from './BankAccountWidgetCard.module.css';
import type { BankAccount } from './BankAccountPicker';
import type { BankingAccountsListResponse } from '@bigcapital/sdk-ts';
import { Icon } from '@/components/Icon';

export interface BankAccountWidgetAction {
  label: string;
  to: string;
}

export interface BankAccountWidgetChangeAccount {
  label: string;
  account: BankAccount;
  bankAccounts: BankingAccountsListResponse;
  accountLabel: string;
  accountsLabel: string;
  searchLabel: string;
  noResultsLabel: string;
  onSelect: (account: BankAccount) => void;
}

export interface BankAccountWidgetReconcile {
  label: string;
  onClick: () => void;
}

export interface BankAccountWidgetCardViewProps {
  title: string;
  code?: string | null;
  isFeedsActive?: boolean;
  showSensitiveData: boolean;
  connectedLabel: string;
  connectedTooltipLabel: string;
  statusLabel?: string;
  bankBalance?: number | null;
  bookBalance?: number | null;
  formatBalance: (amount: number | null | undefined) => string;
  bankBalanceLabel: string;
  bookBalanceLabel: string;
  differenceLabel: string;
  actionsLabel: string;
  actions: readonly BankAccountWidgetAction[];
  changeAccount?: BankAccountWidgetChangeAccount;
  reconcile?: BankAccountWidgetReconcile;
}

/**
 * Pure bank account widget card: renders the given account state without
 * fetching data or depending on query state.
 */
export function BankAccountWidgetCardView({
  title,
  code,
  isFeedsActive,
  showSensitiveData,
  connectedLabel,
  connectedTooltipLabel,
  statusLabel,
  bankBalance,
  bookBalance,
  formatBalance,
  bankBalanceLabel,
  bookBalanceLabel,
  differenceLabel,
  actionsLabel,
  actions,
  changeAccount,
  reconcile,
}: BankAccountWidgetCardViewProps) {
  const history = useHistory();
  const [openContent, setOpenContent] = useState<'menu' | 'action' | null>(
    null,
  );
  const isActionOpen = openContent === 'action' && changeAccount != null;
  const difference =
    bankBalance == null || bookBalance == null
      ? null
      : bankBalance - bookBalance;

  return (
    <DashboardWidgetCard
      title={title}
      subtitle={showSensitiveData ? code : <HiddenDashboardValue />}
      titleAccessory={
        isFeedsActive ? (
          <Tooltip
            className={styles.connectionTooltip}
            content={connectedTooltipLabel}
            placement="top"
          >
            <span
              className={styles.connected}
              role="img"
              aria-label={connectedLabel}
            />
          </Tooltip>
        ) : null
      }
      actions={
        <Popover
          minimal
          placement="bottom-end"
          popupKind={isActionOpen ? PopupKind.DIALOG : PopupKind.MENU}
          isOpen={openContent != null}
          onInteraction={(isOpen) => setOpenContent(isOpen ? 'menu' : null)}
          shouldReturnFocusOnClose
          content={
            isActionOpen ? (
              <div role="dialog" aria-label={changeAccount.label}>
                <BankAccountPicker
                  account={changeAccount.account}
                  bankAccounts={changeAccount.bankAccounts}
                  showSensitiveData={showSensitiveData}
                  accountLabel={changeAccount.accountLabel}
                  accountsLabel={changeAccount.accountsLabel}
                  searchLabel={changeAccount.searchLabel}
                  noResultsLabel={changeAccount.noResultsLabel}
                  onSelect={(option) => {
                    changeAccount.onSelect(option);
                    setOpenContent(null);
                  }}
                />
              </div>
            ) : (
              <Menu aria-label={actionsLabel}>
                {actions.map(({ label: actionLabel, to }) => (
                  <MenuItem
                    key={to}
                    text={actionLabel}
                    tagName="button"
                    onClick={() => history.push(to)}
                  />
                ))}
                {changeAccount && (
                  <MenuItem
                    tagName="button"
                    text={changeAccount.label}
                    shouldDismissPopover={false}
                    onClick={() => setOpenContent('action')}
                  />
                )}
              </Menu>
            )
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
      {statusLabel ? (
        <p className={styles.status} role="status">
          {statusLabel}
        </p>
      ) : null}
      <dl className={styles.balances}>
        <div className={cardStyles.metric}>
          <dt>{bankBalanceLabel}</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={bankBalance}
              format={formatBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
        <div className={cardStyles.metric}>
          <dt>{bookBalanceLabel}</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={bookBalance}
              format={formatBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
      </dl>
      <dl className={styles.difference}>
        <dt>{differenceLabel}</dt>
        <dd>
          <DashboardMoney
            amount={difference}
            format={formatBalance}
            visible={showSensitiveData}
          />
        </dd>
      </dl>
      {reconcile && (
        <Button
          className={styles.reconcileButton}
          variant="minimal"
          size="small"
          text={reconcile.label}
          onClick={reconcile.onClick}
        />
      )}
    </DashboardWidgetCard>
  );
}
