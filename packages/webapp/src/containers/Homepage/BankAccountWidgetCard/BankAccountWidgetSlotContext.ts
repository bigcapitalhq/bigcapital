import { createContext, useContext } from 'react';

export const bankAccountSettings = [
  'primaryBankAccountId',
  'secondaryBankAccountId',
] as const;

type BankAccountSetting = (typeof bankAccountSettings)[number];

export const BankAccountWidgetSlotContext =
  createContext<BankAccountSetting | null>(null);

export function useBankAccountWidgetSlot() {
  const settingKey = useContext(BankAccountWidgetSlotContext);
  if (!settingKey) {
    throw new Error('BankAccountWidgetCard requires a dashboard slot.');
  }
  return settingKey;
}
