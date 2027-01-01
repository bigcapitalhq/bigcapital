import intl from 'react-intl-universal';
import styled from 'styled-components';
import { useBatchDetailsContext } from './BatchDetailsProvider';
import { dynamicColumns } from './dynamicColumns';
import { FinancialSheet } from '@/components';
import { FinancialStatementTable } from '@/containers/FinancialStatements/FinancialStatementTable';
import { useStatementColumns } from '@/containers/FinancialStatements/statementColumns';

interface BatchDetailsTableProps {
  companyName: string;
}

/** Displays batch details in report order with the item name visible while scrolling. */
export function BatchDetailsTable({ companyName }: BatchDetailsTableProps) {
  const { batchDetails } = useBatchDetailsContext();
  const { table, meta } = batchDetails ?? {};
  const columns = useStatementColumns(table, dynamicColumns);

  return (
    <BatchDetailsSheet
      companyName={companyName}
      sheetType={intl.get('batch_details')}
      dateText={meta?.formattedDateRange ?? meta?.formattedAsDate}
      fullWidth
    >
      <FinancialStatementTable
        reportId="batch-details"
        accountColumn="item_name"
        columns={columns}
        data={table?.rows ?? []}
        numFrozenColumns={1}
        enableSorting={false}
        enableGhostCells
        noResults={intl.get('batch.no_results')}
      />
    </BatchDetailsSheet>
  );
}

const BatchDetailsSheet = styled(FinancialSheet)`
  min-width: 0;
`;
