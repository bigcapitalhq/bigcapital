import { useBudgetVsActualContext } from './BudgetVsActualBoot';
import { budgetVsActualDynamicColumns } from './dynamicColumns';
import { FinancialSheet } from '@/components';
import { FinancialStatementTable } from '@/containers/FinancialStatements/FinancialStatementTable';
import { useStatementColumns } from '@/containers/FinancialStatements/statementColumns';
import { useCurrentOrganizationName } from '@/hooks/query';

/**
 * Renders the shared statement table with the budget comparison columns.
 */
export function BudgetVsActualTable() {
  const organizationName = useCurrentOrganizationName();
  const { budgetVsActual } = useBudgetVsActualContext();

  const { table, meta, query } = budgetVsActual ?? {};
  const columns = useStatementColumns(table, budgetVsActualDynamicColumns);

  return (
    <FinancialSheet
      companyName={organizationName}
      sheetType={meta?.sheetName ?? 'Budget vs Actual'}
      dateText={meta?.formattedDateRange}
      basis={query?.basis}
    >
      {/* Reset expansion when the new budget's rows replace the previous report. */}
      <FinancialStatementTable
        key={query?.budgetId}
        reportId="budget-vs-actual"
        accountColumn="account"
        columns={columns}
        data={table?.rows ?? []}
        initialExpansionDepth={Number.POSITIVE_INFINITY}
        numFrozenColumns={1}
        enableSorting={false}
      />
    </FinancialSheet>
  );
}
