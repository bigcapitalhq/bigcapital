import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { agingSummaryDynamicColumns } from './dynamicColumns';
import type {
  PayableAgingTableResponse,
  ReceivableAgingTableResponse,
} from '@bigcapital/sdk-ts';
import { FinancialSheet } from '@/components';

interface AgingSummaryTableProps {
  reportId: 'ar-aging' | 'ap-aging';
  companyName: string;
  sheetType: string;
  report?: ReceivableAgingTableResponse | PayableAgingTableResponse;
}

/** Renders the receivable or payable aging rows supplied by the report. */
export function AgingSummaryTable({
  reportId,
  companyName,
  sheetType,
  report,
}: AgingSummaryTableProps) {
  const { table, meta } = report ?? {};
  const columns = useStatementColumns(table, agingSummaryDynamicColumns);
  const accountColumn =
    reportId === 'ar-aging' ? 'customer_name' : 'vendor_name';

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={sheetType}
      // Use the SDK's formatted date without the localized as-of label.
      dateText={meta?.formattedAsDate}
    >
      <FinancialStatementTable
        reportId={reportId}
        accountColumn={accountColumn}
        columns={columns}
        data={table?.rows ?? []}
        numFrozenColumns={1}
        enableSorting
        enableMultiSort={false}
      />
    </FinancialSheet>
  );
}
