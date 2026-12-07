import { Intent } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { BankAccountWidgetCard } from './BankAccountWidgetCard/BankAccountWidgetCard';
import { AppToaster } from '@/components/AppToaster';
import {
  AbilitySubject,
  CashflowAction,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { useCashflowAccounts } from '@/hooks/query/cashflow-accounts';
import { useSaveSettings, useSettings } from '@/hooks/query/settings';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

const bankAccountSettings = [
  'primaryBankAccountId',
  'secondaryBankAccountId',
] as const;

export function DashboardBankAccountWidgetCards() {
  const ability = useAbilityContext();
  const canViewBankAccounts = ability.can(
    CashflowAction.View,
    AbilitySubject.Cashflow,
  );
  const { data: cashflowAccounts } = useCashflowAccounts(undefined, {
    enabled: canViewBankAccounts,
  });
  const { data: settings, isLoading: isSettingsLoading } = useSettings({
    enabled: canViewBankAccounts,
  });
  const { mutate: saveSettings, isPending: isSaving } = useSaveSettings({
    onError: () =>
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('homepage.bank_account.save_error'),
      }),
  });

  if (!canViewBankAccounts || !cashflowAccounts || isSettingsLoading) {
    return null;
  }

  const canChangeBankAccount = ability.can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );
  const bankAccounts = cashflowAccounts.filter(
    ({ accountType }) => accountType === 'bank',
  );

  return bankAccountSettings.slice(0, bankAccounts.length).map((key, slot) => {
    const account =
      bankAccounts.find(({ id }) => id === settings?.homepage?.[key]) ??
      bankAccounts[slot];

    return (
      <BankAccountWidgetCard
        key={key}
        account={account}
        bankAccounts={bankAccounts}
        onAccountChange={
          canChangeBankAccount && settings && !isSaving
            ? (accountId) =>
                saveSettings({
                  options: [{ group: 'homepage', key, value: accountId }],
                })
            : undefined
        }
      />
    );
  });
}
