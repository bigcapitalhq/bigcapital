import { isNegativeAmount } from '@bigcapital/utils';
import { useMemo, useState } from 'react';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { agingSummaryDynamicColumns } from './dynamicColumns';
import type {
  PayableAgingTableResponse,
  ReceivableAgingTableResponse,
} from '@bigcapital/sdk-ts';
import type { SortingState } from '@tanstack/react-table';
import { FinancialSheet } from '@/components';

interface AgingSummaryTableProps {
  reportId: 'ar-aging' | 'ap-aging';
  companyName: string;
  sheetType: string;
  report?: ReceivableAgingTableResponse | PayableAgingTableResponse;
}

/** Compares formatted balances without currency symbols or grouping separators. */
function balanceValue(amount: string) {
  const magnitude = Number(
    amount.match(/[\d][\d,.]*/)?.[0].replace(/,/g, '') ?? 0,
  );
  return isNegativeAmount(amount) ? -magnitude : magnitude;
}

/** Renders receivable and payable aging buckets with the total below sorted contacts. */
export function AgingSummaryTable({
  reportId,
  companyName,
  sheetType,
  report,
}: AgingSummaryTableProps) {
  const table = report?.table;
  // The response includes the localized as-of label, which the SDK omits.
  const meta:
    | (ReceivableAgingTableResponse['meta'] & { formattedDateRange?: string })
    | undefined = report?.meta;
  const columns = useStatementColumns(table, agingSummaryDynamicColumns);
  const accountColumn =
    reportId === 'ar-aging' ? 'customer_name' : 'vendor_name';
  const [sorting, setSorting] = useState<SortingState>([]);
  const data = useMemo(() => {
    const rows = table?.rows ?? [];
    const [sort] = sorting;
    if (!sort || !table) return rows;
    const index = columns.findIndex((column) => column.id === sort.id);
    if (index < 0) return rows;
    const cellIndex = table.columns[index].cellIndex ?? index;

    return [...rows].sort((left, right) => {
      const totalOrder =
        Number(left.rowTypes[0] === 'total') -
        Number(right.rowTypes[0] === 'total');
      if (totalOrder) return totalOrder;
      const a = left.cells[cellIndex]?.value ?? '';
      const b = right.cells[cellIndex]?.value ?? '';
      const order =
        sort.id === accountColumn
          ? a.localeCompare(b, undefined, { numeric: true })
          : balanceValue(a) - balanceValue(b);
      return sort.desc ? -order : order;
    });
  }, [accountColumn, columns, sorting, table]);

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={sheetType}
      dateText={meta?.formattedDateRange ?? meta?.formattedAsDate}
    >
      <FinancialStatementTable
        reportId={reportId}
        accountColumn={accountColumn}
        columns={columns}
        data={data}
        numFrozenColumns={1}
        enableSorting
        enableMultiSort={false}
        manualSorting
        state={{ sorting }}
        onSortingChange={setSorting}
      />
    </FinancialSheet>
  );
}
