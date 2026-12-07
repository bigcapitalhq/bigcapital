import { BankAccountWidgetCard } from './BankAccountWidgetCard/BankAccountWidgetCard';
import {
  bankAccountSettings,
  BankAccountWidgetSlotContext,
} from './BankAccountWidgetCard/BankAccountWidgetSlotContext';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import { useSettings } from '@/hooks/query/settings';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function DashboardBankAccountWidgetCards() {
  const ability = useAbilityContext();
  const canViewBankAccounts = ability.can(
    CashflowAction.View,
    AbilitySubject.Cashflow,
  );
  const { data: settings } = useSettings({
    enabled: canViewBankAccounts,
  });
  if (!canViewBankAccounts) {
    return null;
  }
  return bankAccountSettings.map((key) => {
    const accountId = settings?.homepage?.[key];

    if (typeof accountId !== 'number') {
      return null;
    }
    return (
      <BankAccountWidgetSlotContext.Provider key={key} value={key}>
        <BankAccountWidgetCard accountId={accountId} />
      </BankAccountWidgetSlotContext.Provider>
    );
  });
}
