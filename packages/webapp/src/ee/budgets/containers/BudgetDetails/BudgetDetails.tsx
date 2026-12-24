import classNames from 'classnames';
import React from 'react';
import {
  getBudgetAccounts,
  getBudgetAccountTree,
  getBudgetFormInitialValues,
  getBudgetPeriods,
} from '../BudgetForm/utils';
import { BudgetDetailsActionsBar } from './BudgetDetailsActionsBar';
import { BudgetDetailsEntriesTable } from './BudgetDetailsEntriesTable';
import { BudgetDetailsHeader } from './BudgetDetailsHeader';
import { useBudgetDetailsContext } from './BudgetDetailsProvider';
import { CLASSES } from '@/constants/classes';

/**
 * Read-only budget details.
 */
export function BudgetDetails() {
  const { budget, accountTrees } = useBudgetDetailsContext();

  // Form-like values derived from the budget, reusing the form utils
  // to resolve the entries map, periods, account tree, and totals.
  const values = React.useMemo(
    () => (budget ? getBudgetFormInitialValues(budget) : undefined),
    [budget],
  );
  const accountTree = React.useMemo(
    () => getBudgetAccountTree(accountTrees, budget?.budgetType ?? null),
    [accountTrees, budget?.budgetType],
  );
  const visibleAccounts = React.useMemo(
    () => getBudgetAccounts(accountTree),
    [accountTree],
  );
  const periods = React.useMemo(
    () => getBudgetPeriods(budget?.fromDate, budget?.toDate),
    [budget?.fromDate, budget?.toDate],
  );

  if (!budget || !values) {
    return null;
  }

  return (
    <>
      <BudgetDetailsActionsBar budgetId={budget.id} />

      <div
        className={classNames(
          CLASSES.PAGE_FORM,
          CLASSES.PAGE_FORM_STRIP_STYLE,
          'page-form--budget',
        )}
      >
        <BudgetDetailsHeader />

        <div className={classNames(CLASSES.PAGE_FORM_BODY)}>
          <BudgetDetailsEntriesTable
            periods={periods}
            accountTree={accountTree}
            visibleAccounts={visibleAccounts}
            values={values}
          />
        </div>
      </div>
    </>
  );
}
