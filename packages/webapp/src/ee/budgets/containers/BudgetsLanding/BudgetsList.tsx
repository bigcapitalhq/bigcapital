import * as FF from 'fp-ts/function';
import React from 'react';
import { BudgetsActionsBar } from './BudgetsActionsBar';
import { BudgetsDataTable } from './BudgetsDataTable';
import { BudgetsListProvider } from './BudgetsListProvider';
import { withBudgets } from './withBudgets';
import { withBudgetsActions } from './withBudgetsActions';
import type { WithBudgetsProps } from './withBudgets';
import type { WithBudgetsActionsProps } from './withBudgetsActions';
import { DashboardPageContent } from '@/components';
import { transformTableStateToQuery } from '@/utils';

interface BudgetsListInnerProps
  extends Pick<
      WithBudgetsProps,
      'budgetsTableState' | 'budgetsTableStateChanged'
    >,
    Pick<
      WithBudgetsActionsProps,
      'resetBudgetsTableState' | 'setBudgetsTableState'
    > {}

/**
 * Budgets list page.
 */
function BudgetsListInner({
  // #withBudgets
  budgetsTableState,
  budgetsTableStateChanged,

  // #withBudgetsActions
  resetBudgetsTableState,
  setBudgetsTableState,
}: BudgetsListInnerProps) {
  const [selectedIds, setSelectedIds] = React.useState<number[]>([]);

  // Resets the budgets table state once the page unmount.
  React.useEffect(
    () => () => {
      resetBudgetsTableState();
    },
    [resetBudgetsTableState],
  );

  return (
    <BudgetsListProvider
      query={transformTableStateToQuery(budgetsTableState)}
      tableStateChanged={!!budgetsTableStateChanged}
    >
      <BudgetsActionsBar
        searchKeyword={budgetsTableState.searchKeyword ?? ''}
        onSearchChange={(searchKeyword) =>
          setBudgetsTableState({ searchKeyword })
        }
        selectedIds={selectedIds}
        onClearSelection={() => setSelectedIds([])}
      />
      <DashboardPageContent>
        <BudgetsDataTable
          selectedIds={selectedIds}
          setSelectedIds={setSelectedIds}
        />
      </DashboardPageContent>
    </BudgetsListProvider>
  );
}

export const BudgetsList = FF.pipe(
  BudgetsListInner,
  withBudgets(({ budgetsTableState, budgetsTableStateChanged }) => ({
    budgetsTableState,
    budgetsTableStateChanged,
  })),
  withBudgetsActions,
);
