import { Intent } from '@blueprintjs/core';
import { useIsMutating } from '@tanstack/react-query';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { formatDashboardAmount } from '../dashboardFormat';
import { useHomepageVisibility } from '../HomepageProvider';
import { BankAccountWidgetCardSkeleton } from './BankAccountWidgetCardSkeleton';
import { BankAccountWidgetCardView } from './BankAccountWidgetCardView';
import { useBankAccountWidgetSlot } from './BankAccountWidgetSlotContext';
import type { BankAccountWidgetAction } from './BankAccountWidgetCardView';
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
import { useSaveSettings } from '@/hooks/query/settings';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

const bankAccountSaveKey = ['homepage', 'bankAccountSelection'] as const;

const selectBankAccounts = (accounts: BankingAccountsListResponse) =>
  accounts.filter(({ accountType }) => accountType === 'bank');

interface BankAccountWidgetCardProps {
  accountId: number;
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
  const { data: details, isPending } = useCashflowAccount(accountId);
  const { mutate: saveSettings } = useSaveSettings({
    mutationKey: bankAccountSaveKey,
    onError: () =>
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('homepage.bank_account.save_error'),
      }),
  });

  const isSaving = useIsMutating({ mutationKey: bankAccountSaveKey }) > 0;
  const selectedAccount = bankAccounts?.find(({ id }) => id === accountId);
  const canChangeAccount =
    !isSaving &&
    ability.can(PreferencesAbility.Mutate, AbilitySubject.Preferences);

  // Keep the actions button mounted so the picker can return focus while details load.
  const account = details ?? selectedAccount;
  if (!account) {
    return (
      <BankAccountWidgetCardSkeleton
        label={intl.get('homepage.bank_account.loading')}
        bankBalanceLabel={intl.get('homepage.bank_account.bank_balance')}
        bookBalanceLabel={intl.get('homepage.bank_account.book_balance')}
        differenceLabel={intl.get('homepage.bank_account.balance_difference')}
      />
    );
  }

  const reconciliationRoute = `/reconcile?accountId=${account.id}`;
  const canReconcile =
    account.isReconciliationSupported &&
    ability.can(CashflowAction.Reconcile, AbilitySubject.Cashflow);

  const accountActions: BankAccountWidgetAction[] = [
    {
      label: intl.get('homepage.bank_account.view_transactions'),
      to: `/cashflow-accounts/${account.id}/transactions`,
    },
    ...(canReconcile
      ? [
          {
            label: intl.get('homepage.bank_account.reconcile_transactions'),
            to: reconciliationRoute,
          },
        ]
      : []),
  ];

  return (
    <BankAccountWidgetCardView
      title={account.name}
      code={account.code}
      isFeedsActive={account.isFeedsActive}
      showSensitiveData={showSensitiveData}
      connectedLabel={intl.get('homepage.bank_account.connected')}
      connectedTooltipLabel={intl.get(
        'homepage.bank_account.connected_tooltip',
      )}
      statusLabel={
        details
          ? undefined
          : intl.get(
              isPending
                ? 'homepage.balance.loading'
                : 'homepage.balance.unavailable',
            )
      }
      bankBalance={details?.bankBalance}
      bookBalance={details?.amount}
      formatBalance={(amount) =>
        amount == null
          ? '—'
          : formatDashboardAmount(amount, account.currencyCode)
      }
      bankBalanceLabel={intl.get('homepage.bank_account.bank_balance')}
      bookBalanceLabel={intl.get('homepage.bank_account.book_balance')}
      differenceLabel={intl.get('homepage.bank_account.balance_difference')}
      actionsLabel={intl.get('homepage.widget_actions', {
        title: account.name,
      })}
      actions={accountActions}
      changeAccount={
        canChangeAccount &&
        selectedAccount &&
        bankAccounts &&
        bankAccounts.length > 1
          ? {
              label: intl.get('homepage.bank_account.change_account'),
              account: selectedAccount,
              bankAccounts,
              accountLabel: intl.get('banking.reconciliation.bank_account'),
              accountsLabel: intl.get('sidebar.bank_accounts'),
              searchLabel: intl.get('homepage.bank_account.search_accounts'),
              noResultsLabel: intl.get(
                'homepage.bank_account.no_matching_accounts',
              ),
              onSelect: (option) => {
                if (option.id !== selectedAccount.id) {
                  saveSettings({
                    options: [{ group: 'homepage', key, value: option.id }],
                  });
                }
              },
            }
          : undefined
      }
      reconcile={
        canReconcile
          ? {
              label: intl.get('homepage.bank_account.reconcile_transactions'),
              onClick: () => history.push(reconciliationRoute),
            }
          : undefined
      }
    />
  );
}
