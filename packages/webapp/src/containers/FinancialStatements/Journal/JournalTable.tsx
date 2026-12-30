import { isNegativeAmount } from '@bigcapital/utils';
import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import classNames from 'classnames';
import intl from 'react-intl-universal';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { getReportRowTestId } from '../reportTestIds';
import { useJournalSheetColumns } from './dynamicColumns';
import { useJournalSheetContext } from './JournalProvider';
import styles from './JournalTable.module.scss';
import type { JournalRow } from './dynamicColumns';
import type { BP_TableProps } from '@bigcapitalhq/blueprintjs-react-table';
import { FinancialSheet } from '@/components/FinancialSheet/FinancialSheet';
import { tableRowTypesToClassnames } from '@/utils';

const rowTestId = getReportRowTestId('journal');

/** Preserves row styling and identifies each entry, total and spacer once on its date cell. */
const getCellProps: BP_TableProps<JournalRow>['getCellProps'] = (cell) => {
  const { row, column } = cell;
  return {
    'data-testId': column.id === 'date' ? rowTestId(row) : undefined,
    className: classNames(tableRowTypesToClassnames(row), {
      'is-negative-amount':
        (column.id === 'debit' || column.id === 'credit') &&
        isNegativeAmount(cell.getValue()),
    }),
  };
};

/** Renders the Journal sheet with sticky headers and virtualized transaction groups. */
export function JournalTable({ companyName }: { companyName: string }) {
  // Journal sheet context.
  const { journalSheet } = useJournalSheetContext();

  // Retrieves the journal table columns.
  const columns = useJournalSheetColumns(journalSheet?.table.columns);

  if (!journalSheet) return null;

  const { table, meta, query } = journalSheet;

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('journal_sheet')}
      dateText={meta.formattedDateRange}
      basis={query.basis}
      fullWidth
    >
      <div className={styles.journal}>
        <BlueprintTable<JournalRow>
          htmlProps={{ id: 'journal', className: 'table--finance' }}
          columns={columns}
          data={table.rows}
          getCellProps={getCellProps}
          enableColumnResizing={false}
          enableRowHeader={false}
          selectionModes={[]}
          enableRowHover
          enableGhostCells
          autoHeight
          enableRowVirtualization
          rowHeight={28}
          overscanRowCount={2}
        />
        {table.rows.length === 0 && (
          <div className={styles.noResults}>
            {intl.get(
              'this_report_does_not_contain_any_data_between_date_period',
            )}
          </div>
        )}
      </div>
    </FinancialSheet>
  );
}
