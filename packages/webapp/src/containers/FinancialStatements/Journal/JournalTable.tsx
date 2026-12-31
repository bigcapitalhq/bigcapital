import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import * as FF from 'fp-ts/function';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { useCallback } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { getReportRowTestId } from '../reportTestIds';
import { statementCellClassName } from '../statementCells';
import { useReportColumnSizing } from '../useReportColumnSizing';
import { useJournalSheetColumns } from './dynamicColumns';
import { useJournalSheetContext } from './JournalProvider';
import type { JournalRow } from './dynamicColumns';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import { FinancialSheet } from '@/components';
import { NS } from '@/constants/classes';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { handleViewTransactionDetail } from '@/containers/FinancialStatements/utils/transactionDrawer';

const rowTestId = getReportRowTestId('journal');

interface JournalTableProps extends WithDrawerActionsProps {
  companyName: string;
}

/**
 * Journal sheet table.
 * @returns {JSX.Element}
 */
function JournalTableInner({
  companyName,

  // #withDrawerActions
  openDrawer,
}: JournalTableProps) {
  // Journal sheet context.
  const { journalSheet } = useJournalSheetContext();

  const { table, meta, query } = journalSheet ?? {};

  /** Opens the detail drawer of the given transaction reference. */
  const handleViewDetail = useCallback(
    (referenceType: string, referenceId: number) => {
      handleViewTransactionDetail({ referenceType, referenceId }, openDrawer);
    },
    [openDrawer],
  );

  // Retrieves the journal table columns.
  const columns = useJournalSheetColumns(table, handleViewDetail);
  const sizingProps = useReportColumnSizing();

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('journal_sheet')}
      dateText={meta?.formattedDateRange}
      basis={query?.basis}
      fullWidth={true}
    >
      <JournalDataTable>
        <BlueprintTable<JournalRow>
          htmlProps={{ className: 'table--finance' }}
          columns={columns}
          data={table?.rows ?? []}
          getCellProps={(cell) => ({
            className: statementCellClassName(cell),
            'data-testId':
              cell.column.id === columns[0]?.id
                ? rowTestId(cell.row)
                : undefined,
          })}
          enableRowHeader={false}
          enableSorting={false}
          {...sizingProps}
          enableGhostCells
          autoHeight
          enableRowVirtualization
          rowHeight={28}
          overscanRowCount={2}
        />
        {!table?.rows.length && (
          <div className="no-results" role="status">
            {intl.get(
              'this_report_does_not_contain_any_data_between_date_period',
            )}
          </div>
        )}
      </JournalDataTable>
    </FinancialSheet>
  );
}

export const JournalTable = FF.pipe(JournalTableInner, withDrawerActions);

const JournalDataTable = styled.div`
  .table--finance {
    --bp6-table-inset-border-bottom-default: inset 0 0 0 0;
    --bp6-table-dark-cell-text-color: var(--color-datatable-constrant-text);
    color: var(--color-datatable-constrant-text);
    &:last-child {
      border-bottom: 1px solid var(--color-datatable-constrant-cell-border);
    }
  }

  .row_type--TOTAL {
    font-weight: 600;
  }

  .no-results {
    padding: 18px 20px;
    color: var(--color-datatable-no-results-text);
    font-size: 14px;
    text-align: center;
    border-bottom: 1px solid #ddd;

    .${NS}-dark & {
      border-bottom-color: var(--color-dark-gray5);
    }
  }
`;
