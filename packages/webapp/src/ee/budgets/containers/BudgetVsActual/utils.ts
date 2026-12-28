import moment from 'moment';
import intl from 'react-intl-universal';
import * as Yup from 'yup';
import type { AccountingBasis } from '@/hooks/query/settings';
import type { Budget } from '@bigcapital/sdk-ts';
import { useAccountingReportQuery } from '@/containers/FinancialStatements/useAccountingReportQuery';
import { transformToForm } from '@/utils';

const defaultAccountFilterOption = {
  key: 'budget-accounts-and-transactions',
  label: 'budget_vs_actual.filter_budget_and_actual_accounts',
  hint: 'budget_vs_actual.filter_budget_and_actual_accounts_hint',
  budgetAccounts: true,
  noneTransactions: true,
} as const;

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
  defaultAccountFilterOption,
] as const;

export interface BudgetVsActualFormValues {
  budgetId: number | string;
  basis: AccountingBasis;
  displayColumnsType: string;
  fromDate: Date | string;
  toDate: Date | string;
  filterByOption: string;
  numberFormat: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Resolves a saved selection to an available report filter.
 */
const getAccountFilterOption = (key: unknown) =>
  accountFilterOptions.find((option) => option.key === key) ??
  defaultAccountFilterOption;

/**
 * Builds the dropdown items using the current report language.
 */
export const getBudgetVsActualAccountFilterItems = () =>
  accountFilterOptions.map(({ key, label, hint }) => ({
    key,
    name: intl.get(label),
    description: intl.get(hint),
  }));

/**
 * Converts the selected account mode to the report query flags.
 */
export const getBudgetVsActualAccountFilter = (key: unknown) => {
  const { budgetAccounts, noneTransactions } = getAccountFilterOption(key);
  return { budgetAccounts, noneTransactions };
};

/**
 * Retrieves the default budget vs actual query.
 */
export const getDefaultBudgetVsActualQuery = (
  basis: AccountingBasis = 'accrual',
) => ({
  budgetId: '',
  basis,
  displayColumnsType: 'month',
  fromDate: '',
  toDate: '',
  filterByOption: defaultAccountFilterOption.key,
  numberFormat: {},
  showDifference: false,
  showDifferencePercentage: false,
});

/**
 * Parses the budget vs actual query.
 */
const parseBudgetVsActualQuery = (
  locationQuery: Record<string, unknown>,
  organizationBasis: AccountingBasis,
): BudgetVsActualFormValues => {
  const defaultQuery = getDefaultBudgetVsActualQuery(organizationBasis);
  const { basis } = locationQuery;

  return {
    ...defaultQuery,
    ...transformToForm(locationQuery, defaultQuery),
    basis: basis === 'cash' || basis === 'accrual' ? basis : organizationBasis,
    filterByOption: getAccountFilterOption(locationQuery.filterByOption).key,
  };
};

/**
 * Retrieves the budget vs actual query.
 */
export const useBudgetVsActualQuery = () => {
  const { query, setLocationQuery } = useAccountingReportQuery(
    parseBudgetVsActualQuery,
  );
  return [query, setLocationQuery] as const;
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
 * Retrieves the calendar bounds of a saved budget.
 */
export const getBudgetVsActualDateBounds = (budget: Budget) => ({
  minDate: moment(budget.fromDate).startOf('day').toDate(),
  maxDate: moment(budget.toDate).endOf('day').toDate(),
});

export const getBudgetVsActualQueryValidation = (budgets: Budget[]) => {
  const budgetDate = Yup.date()
    .optional()
    .when('budgetId', (id: number, schema: Yup.DateSchema) => {
      const budget = budgets.find(({ id: budgetId }) => budgetId === id);
      if (!budget) return schema;

      const { minDate, maxDate } = getBudgetVsActualDateBounds(budget);
      return schema.min(minDate).max(maxDate);
    });

  return Yup.object().shape({
    budgetId: Yup.number()
      .required()
      .oneOf(
        budgets.map(({ id }) => id),
        intl.get('budget_vs_actual.select_budget'),
      )
      .label(intl.get('budget_vs_actual.filter_budget')),
    fromDate: budgetDate.label(intl.get('from_date')),
    toDate: budgetDate
      .test(
        'date-order',
        intl.get('budget.form.date_range_error'),
        function (toDate) {
          const fromDate: Date | undefined = this.parent.fromDate;
          return (
            !fromDate || !toDate || !moment(toDate).isBefore(fromDate, 'day')
          );
        },
      )
      .label(intl.get('to_date')),
  });
};
