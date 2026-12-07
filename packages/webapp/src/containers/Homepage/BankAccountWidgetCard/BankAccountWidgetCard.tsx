import { Button, Intent, Tooltip } from '@blueprintjs/core';
import { useIsMutating } from '@tanstack/react-query';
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
import { useHomepageVisibility } from '../HomepageProvider';
import { BankAccountPicker } from './BankAccountPicker';
import styles from './BankAccountWidgetCard.module.css';
import {
  bankAccountSettings,
  useBankAccountWidgetSlot,
} from './BankAccountWidgetSlotContext';
import type { BankingAccountsListResponse } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components/AppToaster';
import {
  AbilitySubject,
  CashflowAction,
  PreferencesAbility,
} from '@/constants/abilityOption';
import {
  useCashflowAccount,
  useCashflowAccounts,
} from '@/hooks/query/cashflow-accounts';
import { useSaveSettings, useSettings } from '@/hooks/query/settings';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

const bankAccountSaveKey = ['homepage', 'bankAccountSelection'] as const;

const selectBankAccounts = (accounts: BankingAccountsListResponse) =>
  accounts.filter(({ accountType }) => accountType === 'bank');

interface BankAccountWidgetCardProps {
  accountId?: number;
}

export function BankAccountWidgetCard({
  accountId,
}: BankAccountWidgetCardProps) {
  const key = useBankAccountWidgetSlot();
  const { showSensitiveData } = useHomepageVisibility();
  const history = useHistory();
  const ability = useAbilityContext();
  const { data: bankAccounts } = useCashflowAccounts(undefined, {
    select: selectBankAccounts,
  });
  const defaultAccount = bankAccounts?.[bankAccountSettings.indexOf(key)];
  const selectedAccount =
    defaultAccount &&
    (bankAccounts?.find(({ id }) => id === accountId) ?? defaultAccount);
  const { data: settings, isPending: isSettingsPending } = useSettings({
    enabled: false,
  });
  const { data: details, isPending } = useCashflowAccount(
    isSettingsPending ? undefined : selectedAccount?.id,
  );
  const { mutate: saveSettings } = useSaveSettings({
    mutationKey: bankAccountSaveKey,
    onError: () =>
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('homepage.bank_account.save_error'),
      }),
  });
  const isSaving = useIsMutating({ mutationKey: bankAccountSaveKey }) > 0;

  if (isSettingsPending || !bankAccounts || !selectedAccount) {
    return null;
  }

  const canChangeBankAccount =
    Boolean(settings) &&
    !isSaving &&
    ability.can(PreferencesAbility.Mutate, AbilitySubject.Preferences);
  const account = details ?? selectedAccount;
  const reconciliationRoute = `/reconcile?accountId=${selectedAccount.id}`;
  const canReconcile =
    account.isReconciliationSupported &&
    ability.can(CashflowAction.Reconcile, AbilitySubject.Cashflow);
  const reconcileLabel = intl.get(
    'homepage.bank_account.reconcile_transactions',
  );
  const accountActions = [
    {
      label: intl.get('homepage.bank_account.view_transactions'),
      to: `/cashflow-accounts/${selectedAccount.id}/transactions`,
    },
  ];

  if (canReconcile) {
    accountActions.push({
      label: reconcileLabel,
      to: reconciliationRoute,
    });
  }

  const bankBalance = details?.bankBalance;
  const bookBalance = details?.amount;
  const difference =
    bankBalance == null || bookBalance == null
      ? null
      : bankBalance - bookBalance;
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
            canChangeBankAccount && bankAccounts.length > 1
              ? {
                  label: intl.get('homepage.bank_account.change_account'),
                  renderContent: (close) => (
                    <BankAccountPicker
                      account={selectedAccount}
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
                        if (option.id !== selectedAccount.id) {
                          saveSettings({
                            options: [
                              { group: 'homepage', key, value: option.id },
                            ],
                          });
                        }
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
      {details ? null : (
        <p className={styles.status} role="status">
          {intl.get(
            isPending
              ? 'homepage.balance.loading'
              : 'homepage.balance.unavailable',
          )}
        </p>
      )}
      <dl className={styles.balances}>
        <div className={cardStyles.metric}>
          <dt>{intl.get('homepage.bank_account.bank_balance')}</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={bankBalance}
              format={formatBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
        <div className={cardStyles.metric}>
          <dt>{intl.get('homepage.bank_account.book_balance')}</dt>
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
