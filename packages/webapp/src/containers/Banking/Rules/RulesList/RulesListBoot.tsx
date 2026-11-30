import { isEmpty } from 'lodash';
import React, { createContext } from 'react';
import type { BankRuleTableRow } from './hooks';
import { useBankRules } from '@/hooks/query/banking';

interface RulesListBootValues {
  bankRules?: BankRuleTableRow[];
  isBankRulesLoading: boolean;
  isBankRulesFetching: boolean;
  isEmptyState: boolean;
}

const RulesListBootContext = createContext<RulesListBootValues>(
  {} as RulesListBootValues,
);

interface RulesListBootProps {
  children: React.ReactNode;
}

function RulesListBoot({ ...props }: RulesListBootProps) {
  const {
    data: bankRules,
    isLoading: isBankRulesLoading,
    isFetching: isBankRulesFetching,
  } = useBankRules();

  const isEmptyState = !isBankRulesLoading && isEmpty(bankRules);

  const provider = {
    bankRules: bankRules as BankRuleTableRow[] | undefined,
    isBankRulesLoading,
    isBankRulesFetching,
    isEmptyState,
  } as RulesListBootValues;

  return <RulesListBootContext.Provider {...props} value={provider} />;
}

const useRulesListBoot = () =>
  React.useContext<RulesListBootValues>(RulesListBootContext);

export { RulesListBoot, useRulesListBoot };
