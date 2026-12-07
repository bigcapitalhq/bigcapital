import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { useBudgetVsActualContext } from './BudgetVsActualBoot';
import { budgetVsActualDynamicColumns } from './dynamicColumns';
import { useCurrentOrganizationName } from '@/hooks/query';

/** Renders the shared statement table with the budget comparison columns. */
export function BudgetVsActualTable() {
  const organizationName = useCurrentOrganizationName();
  const { budgetVsActual } = useBudgetVsActualContext();

  const { table, meta, query } = budgetVsActual ?? {};
  const columns = useStatementColumns(table, budgetVsActualDynamicColumns);

  return (
    <FinancialStatementTable
      reportId="budget-vs-actual"
      companyName={organizationName}
      sheetType={meta?.sheetName ?? 'Budget vs Actual'}
      dateText={meta?.formattedDateRange}
      basis={query?.basis}
      columns={columns}
      rows={table?.rows}
      initialExpansionDepth={Number.POSITIVE_INFINITY}
      headerLoading={true}
    />
  );
}
