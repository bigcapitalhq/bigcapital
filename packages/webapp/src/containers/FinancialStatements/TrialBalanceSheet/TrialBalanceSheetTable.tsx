import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useFinancialReportSorting } from '../useReportSorting';
import { useTrialBalanceSheetTableColumns } from './hooks';
import { useTrialBalanceSheetContext } from './TrialBalanceProvider';
import { FinancialSheet } from '@/components';

interface TrialBalanceSheetTableProps {
  companyName: string;
}

/**
 * Trial Balance sheet data table.
 */
export function TrialBalanceSheetTable({
  companyName,
}: TrialBalanceSheetTableProps) {
  // Trial balance sheet context.
  const { trialBalanceSheet, pageQuery, setPageQuery } =
    useTrialBalanceSheetContext();
  const { table, meta, query } = trialBalanceSheet ?? {};

  // Trial balance sheet table columns.
  const columns = useTrialBalanceSheetTableColumns();

  // Trial balance sheet backend columns sorting.
  const sortingProps = useFinancialReportSorting({
    pageQuery,
    setPageQuery,
  });

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('trial_balance_sheet')}
      dateText={meta?.formattedDateRange}
      basis={query?.basis}
    >
      <FinancialStatementTable
        reportId="trial-balance"
        accountColumn="account"
        columns={columns}
        data={table?.rows ?? []}
        {...sortingProps}
      />
    </FinancialSheet>
  );
}
