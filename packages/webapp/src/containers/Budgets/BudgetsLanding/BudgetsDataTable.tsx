import * as FF from 'fp-ts/function';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { BudgetsEmptyStatus } from './BudgetsEmptyStatus';
import { useBudgetsListContext } from './BudgetsListProvider';
import { BudgetActionsMenu, useBudgetsTableColumns } from './components';
import { withBudgets } from './withBudgets';
import { withBudgetsActions } from './withBudgetsActions';
import type { BudgetTableRow } from './components';
import type { WithBudgetsProps } from './withBudgets';
import type { WithBudgetsActionsProps } from './withBudgetsActions';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import { createDashboardListTable } from '@/components/Datatable/DashboardListTable';
import { AbilitySubject, BudgetAction } from '@/constants/abilityOption';
import { isSmallTableSize, TABLES } from '@/constants/tables';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { useAbilityContext } from '@/hooks';

const Table = createDashboardListTable({
  tableName: TABLES.BUDGETS,
  rowName: 'budget',
  identifierColumn: 'name',
  ActionsMenu: BudgetActionsMenu,
});

interface BudgetsDataTableProps
  extends Pick<WithBudgetsProps, 'budgetsTableState'>,
    Pick<WithBudgetsActionsProps, 'setBudgetsTableState'>,
    Pick<WithAlertActionsProps, 'openAlert'> {
  selectedIds: number[];
  setSelectedIds: (ids: number[]) => void;
}

/**
 * Budgets datatable.
 */
function BudgetsDataTableInner({
  selectedIds,
  setSelectedIds,

  // #withBudgets
  budgetsTableState,

  // #withBudgetsActions
  setBudgetsTableState,

  // #withAlertActions
  openAlert,
}: BudgetsDataTableProps) {
  const history = useHistory();
  const ability = useAbilityContext();
  const selection = ability.can(BudgetAction.Delete, AbilitySubject.Budget)
    ? { selectedIds, setSelectedIds }
    : {};

  // Budgets list context.
  const {
    budgets,
    pagination,
    isBudgetsLoading,
    isBudgetsFetching,
    isEmptyStatus,
    budgetsTableSize,
  } = useBudgetsListContext();

  // Budgets table columns.
  const columns = useBudgetsTableColumns();

  // Handle budget delete action.
  const handleDeleteBudget = (budget: BudgetTableRow) => {
    openAlert('budget-delete', { budgetId: budget.id });
  };

  const handleViewDetails = (budget: BudgetTableRow) => {
    if (ability.can(BudgetAction.View, AbilitySubject.Budget)) {
      history.push(`/budgets/${budget.id}`);
    }
  };

  const handleEditBudget = (budget: BudgetTableRow) => {
    if (ability.can(BudgetAction.Edit, AbilitySubject.Budget)) {
      history.push(`/budgets/${budget.id}/edit`);
    }
  };

  const handleRunBudgetReport = (budget: BudgetTableRow) => {
    history.push(`/financial-reports/budget-vs-actual?budgetId=${budget.id}`);
  };

  // Display empty status instead of the table.
  if (isEmptyStatus) {
    return <BudgetsEmptyStatus />;
  }

  return (
    <Table
      columns={columns}
      data={budgets}
      total={pagination?.total}
      loading={isBudgetsLoading}
      fetching={isBudgetsFetching}
      compact={isSmallTableSize(budgetsTableSize)}
      query={budgetsTableState}
      setQuery={setBudgetsTableState}
      {...selection}
      actions={{
        onDelete: handleDeleteBudget,
        onViewDetails: handleViewDetails,
        onEdit: handleEditBudget,
        onRunBudgetReport: handleRunBudgetReport,
      }}
    />
  );
}

export const BudgetsDataTable = FF.pipe(
  BudgetsDataTableInner,
  withBudgets(({ budgetsTableState }) => ({ budgetsTableState })),
  withBudgetsActions,
  withAlertActions,
);
