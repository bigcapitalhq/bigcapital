import moment from 'moment';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import * as Yup from 'yup';
import { useAppQueryString } from '@/hooks';
import { transformToForm } from '@/utils';

const accountFilterOptions = [
  {
    key: 'all-accounts',
    label: 'all_accounts',
    hint: 'all_accounts_including_with_zero_balance',
    budgetAccounts: false,
    noneTransactions: false,
  },
  {
    key: 'with-transactions',
    label: 'accounts_with_transactions',
    hint: 'budget_vs_actual.filter_actual_accounts_hint',
    budgetAccounts: false,
    noneTransactions: true,
  },
  {
    key: 'budget-accounts',
    label: 'budget_vs_actual.filter_budget_accounts',
    hint: 'budget_vs_actual.filter_budget_accounts_hint',
    budgetAccounts: true,
    noneTransactions: false,
  },
  {
    key: 'budget-accounts-and-transactions',
    label: 'budget_vs_actual.filter_budget_and_actual_accounts',
    hint: 'budget_vs_actual.filter_budget_and_actual_accounts_hint',
    budgetAccounts: true,
    noneTransactions: true,
  },
] as const;

/** Resolves a saved selection to an available report filter. */
const getAccountFilterOption = (key: unknown) =>
  accountFilterOptions.find((option) => option.key === key) ??
  accountFilterOptions[0];

/** Builds the dropdown items using the current report language. */
export const getBudgetVsActualAccountFilterItems = () =>
  accountFilterOptions.map(({ key, label, hint }) => ({
    key,
    name: intl.get(label),
    description: intl.get(hint),
  }));

/** Converts the selected account mode to the report query flags. */
export const getBudgetVsActualAccountFilter = (key: unknown) => {
  const { budgetAccounts, noneTransactions } = getAccountFilterOption(key);
  return { budgetAccounts, noneTransactions };
};

/**
 * Retrieves the default budget vs actual query.
 */
export const getDefaultBudgetVsActualQuery = () => ({
  budgetId: '',
  displayColumnsType: 'month',
  fromDate: '',
  toDate: '',
  filterByOption: accountFilterOptions[0].key,
  numberFormat: {},
  showDifference: false,
  showDifferencePercentage: false,
});

/**
 * Parses the budget vs actual query.
 */
const parseBudgetVsActualQuery = (locationQuery: Record<string, any>) => {
  const defaultQuery = getDefaultBudgetVsActualQuery();

  return {
    ...defaultQuery,
    ...transformToForm(locationQuery, defaultQuery),
    filterByOption: getAccountFilterOption(locationQuery.filterByOption).key,
  };
};

/**
 * Retrieves the budget vs actual query.
 */
export const useBudgetVsActualQuery = () => {
  // Retrieves location query.
  const [locationQuery, setLocationQuery] = useAppQueryString();

  // Merges the default filter query with location URL query.
  const parsedQuery = useMemo(
    () => parseBudgetVsActualQuery(locationQuery),
    [locationQuery],
  );
  return [parsedQuery, setLocationQuery] as const;
};

/**
 * Retrieves the budget vs actual default query.
 */
export const getBudgetVsActualDefaultQuery = () => {
  return {
    ...getDefaultBudgetVsActualQuery(),
    fromDate: moment().startOf('year').toDate(),
    toDate: moment().endOf('year').toDate(),
  };
};

/**
 * Retrieves the budget vs actual query validation.
 */
export const getBudgetVsActualQueryValidation = () =>
  Yup.object().shape({
    budgetId: Yup.number()
      .required()
      .label(intl.get('budget_vs_actual.filter_budget')),
    fromDate: Yup.date().optional().label(intl.get('fromDate')),
    toDate: Yup.date()
      .min(Yup.ref('fromDate'))
      .optional()
      .label(intl.get('toDate')),
  });
