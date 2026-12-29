import { Intent } from '@blueprintjs/core';
import { ApiError } from 'openapi-typescript-fetch';
import React, { createContext, useState } from 'react';
import type { BankRuleTableRow } from './hooks';
import { AppToaster } from '@/components';
import { AbilitySubject, BankRuleAction } from '@/constants/abilityOption';
import { useBankRules, useReorderBankRules } from '@/hooks/query/banking';
import { useAbilityContext } from '@/hooks/utils';

interface RulesListBootValues {
  searchKeyword: string;
  setSearchKeyword: (keyword: string) => void;
  isSearching: boolean;
  bankRules?: BankRuleTableRow[];
  isBankRulesLoading: boolean;
  isBankRulesFetching: boolean;
  isEmptyState: boolean;
  hasOrderChanges: boolean;
  canReorderBankRules: boolean;
  isSavingOrder: boolean;
  changeOrder: (rows: BankRuleTableRow[]) => void;
  revertOrder: () => void;
  submitOrder: () => void;
}

const RulesListBootContext = createContext<RulesListBootValues>(
  {} as RulesListBootValues,
);

interface RulesListBootProps {
  children: React.ReactNode;
}

function RulesListBoot({ ...props }: RulesListBootProps) {
  const [searchKeyword, setSearchKeyword] = useState('');
  const {
    data: bankRules,
    isLoading: isBankRulesLoading,
    isFetching: isBankRulesFetching,
    refetch,
  } = useBankRules();
  const { mutate, isPending: isSavingOrder } = useReorderBankRules();
  const [draftOrder, setDraftOrder] = useState<BankRuleTableRow[] | null>(null);
  const ability = useAbilityContext();
  const canReorderBankRules = ability.can(
    BankRuleAction.Edit,
    AbilitySubject.BankRule,
  );
  const rows = draftOrder ?? (bankRules as BankRuleTableRow[] | undefined);
  const keyword = searchKeyword.trim().toLocaleLowerCase();
  const visibleRows = keyword
    ? rows?.filter((rule) =>
        [
          rule.name,
          rule.conditionsFormatted,
          rule.assignAccountName,
          rule.assignCategoryFormatted,
        ].some((value) =>
          String(value ?? '')
            .toLocaleLowerCase()
            .includes(keyword),
        ),
      )
    : rows;

  const changeOrder = (rows: BankRuleTableRow[]) => {
    if (keyword) return;
    const isSavedOrder =
      rows.length === bankRules?.length &&
      rows.every((rule, index) => rule.id === bankRules[index]?.id);

    setDraftOrder(isSavedOrder ? null : rows);
  };

  const submitOrder = () => {
    if (!draftOrder || !canReorderBankRules || isSavingOrder) return;

    mutate(
      { ruleIds: draftOrder.map(({ id }) => id) },
      {
        onSuccess: () => {
          setDraftOrder(null);
          AppToaster.show({
            message: 'Bank rule order saved.',
            intent: Intent.SUCCESS,
          });
        },
        onError: (error) => {
          const isConflict = error instanceof ApiError && error.status === 409;
          if (isConflict) {
            setDraftOrder(null);
            void refetch();
          }
          AppToaster.show({
            message: isConflict
              ? 'The bank rules changed. Reorder the updated list and submit again.'
              : 'Could not save the bank rule order. Try again.',
            intent: Intent.DANGER,
          });
        },
      },
    );
  };

  const provider: RulesListBootValues = {
    searchKeyword,
    setSearchKeyword,
    isSearching: keyword.length > 0,
    bankRules: visibleRows,
    isBankRulesLoading,
    isBankRulesFetching,
    isEmptyState: !isBankRulesLoading && !rows?.length,
    hasOrderChanges: draftOrder !== null,
    canReorderBankRules,
    isSavingOrder,
    changeOrder,
    revertOrder: () => setDraftOrder(null),
    submitOrder,
  };

  return <RulesListBootContext.Provider {...props} value={provider} />;
}

const useRulesListBoot = () =>
  React.useContext<RulesListBootValues>(RulesListBootContext);

export { RulesListBoot, useRulesListBoot };
