import { Button, Tooltip } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { formatDashboardAmount } from '../dashboardFormat';
import {
  DashboardMoney,
  HiddenDashboardValue,
} from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { useHomepageContext } from '../HomepageProvider';
import { BankAccountPicker, type BankAccount } from './BankAccountPicker';
import styles from './BankAccountWidgetCard.module.css';
import type { BankingAccountsListResponse } from '@bigcapital/sdk-ts';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export interface BankAccountWidgetCardProps {
  account: BankAccount;
  bankAccounts: BankingAccountsListResponse;
  onAccountChange?: (accountId: number) => void;
}

export function BankAccountWidgetCard({
  account,
  bankAccounts,
  onAccountChange,
}: BankAccountWidgetCardProps) {
  const { showSensitiveData } = useHomepageContext();
  const history = useHistory();
  const ability = useAbilityContext();
  const reconciliationRoute = `/reconcile?accountId=${account.id}`;
  const canReconcile =
    account.isReconciliationSupported &&
    ability.can(CashflowAction.Reconcile, AbilitySubject.Cashflow);
  const reconcileLabel = intl.get(
    'homepage.bank_account.reconcile_transactions',
  );
  const accountActions = [
    {
      label: intl.get('homepage.bank_account.view_transactions'),
      to: `/cashflow-accounts/${account.id}/transactions`,
    },
  ];

  if (canReconcile) {
    accountActions.push({
      label: reconcileLabel,
      to: reconciliationRoute,
    });
  }

  const difference =
    account.bankBalance == null || account.amount == null
      ? null
      : account.bankBalance - account.amount;
  const formatBalance = (amount: number | null | undefined) =>
    amount == null ? '—' : formatDashboardAmount(amount, account.currencyCode);

  return (
    <DashboardWidgetCard
      title={account.name}
      subtitle={showSensitiveData ? account.code : <HiddenDashboardValue />}
      titleAccessory={
        account.isFeedsActive ? (
          <Tooltip
            className={styles.connectionTooltip}
            content={intl.get('homepage.bank_account.connected_tooltip')}
            placement="top"
          >
            <span
              className={styles.connected}
              role="img"
              aria-label={intl.get('homepage.bank_account.connected')}
            />
          </Tooltip>
        ) : null
      }
      actions={
        <DashboardWidgetCardActionsPopover
          label={intl.get('homepage.widget_actions', { title: account.name })}
          actions={accountActions}
          actionPopover={
            onAccountChange && bankAccounts.length > 1
              ? {
                  label: intl.get('homepage.bank_account.change_account'),
                  renderContent: (close) => (
                    <BankAccountPicker
                      account={account}
                      bankAccounts={bankAccounts}
                      showSensitiveData={showSensitiveData}
                      accountLabel={intl.get(
                        'banking.reconciliation.bank_account',
                      )}
                      accountsLabel={intl.get('sidebar.bank_accounts')}
                      searchLabel={intl.get(
                        'homepage.bank_account.search_accounts',
                      )}
                      noResultsLabel={intl.get(
                        'homepage.bank_account.no_matching_accounts',
                      )}
                      onSelect={(option) => {
                        if (option.id !== account.id)
                          onAccountChange(option.id);
                        close();
                      }}
                    />
                  ),
                }
              : undefined
          }
        />
      }
    >
      <dl className={styles.balances}>
        <div className={cardStyles.metric}>
          <dt>{intl.get('homepage.bank_account.bank_balance')}</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={account.bankBalance}
              format={formatBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
        <div className={cardStyles.metric}>
          <dt>{intl.get('homepage.bank_account.book_balance')}</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={account.amount}
              format={formatBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
      </dl>
      <dl className={styles.difference}>
        <dt>{intl.get('homepage.bank_account.balance_difference')}</dt>
        <dd>
          <DashboardMoney
            amount={difference}
            format={formatBalance}
            visible={showSensitiveData}
          />
        </dd>
      </dl>
      {canReconcile && (
        <Button
          className={styles.reconcileButton}
          variant="minimal"
          size="small"
          text={reconcileLabel}
          onClick={() => history.push(reconciliationRoute)}
        />
      )}
    </DashboardWidgetCard>
  );
}
