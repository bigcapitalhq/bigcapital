import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import * as FF from 'fp-ts/function';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { useCallback, useMemo } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { getReportRowTestId } from '../reportTestIds';
import { statementCellClassName } from '../statementCells';
import { useReportColumnSizing } from '../useReportColumnSizing';
import { useGeneralLedgerTableColumns } from './dynamicColumns';
import { useGeneralLedgerContext } from './GeneralLedgerProvider';
import type { GeneralLedgerRow } from './dynamicColumns';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import { FinancialSheet } from '@/components';
import { DASHBOARD_ROW_EXPANDER_ICON_PROPS } from '@/components/Datatable/blueprintTable';
import { NS } from '@/constants/classes';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { handleViewTransactionDetail } from '@/containers/FinancialStatements/utils/transactionDrawer';

const rowTestId = getReportRowTestId('general-ledger');

interface GeneralLedgerTableProps extends WithDrawerActionsProps {
  companyName: string;
}

/**
 * General ledger table.
 * @returns {JSX.Element}
 */
function GeneralLedgerTableInner({
  companyName,

  // #withDrawerActions
  openDrawer,
}: GeneralLedgerTableProps) {
  // General ledger context.
  const { generalLedger } = useGeneralLedgerContext();

  const { table, meta } = generalLedger ?? {};

  /** Opens the detail drawer of the given transaction reference. */
  const handleViewDetail = useCallback(
    (referenceType: string, referenceId: number) => {
      handleViewTransactionDetail({ referenceType, referenceId }, openDrawer);
    },
    [openDrawer],
  );

  // Retrieves the general ledger table columns.
  const columns = useGeneralLedgerTableColumns(table, handleViewDetail);
  const sizingProps = useReportColumnSizing();

  // Default expanded rows of general ledger table. Subaccounts start collapsed.
  const expandedRows = useMemo(
    () =>
      Object.fromEntries((table?.rows ?? []).map((_, index) => [index, true])),
    [table?.rows],
  );

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('general_ledger_sheet')}
      dateText={meta?.formattedDateRange}
      fullWidth={true}
    >
      <GeneralLedgerDataTable>
        <BlueprintTable<GeneralLedgerRow>
          key={JSON.stringify(generalLedger?.query)}
          htmlProps={{ className: 'table--finance' }}
          columns={columns}
          data={table?.rows ?? []}
          getSubRows={(row) => row.children}
          initialExpandedRows={expandedRows}
          autoResetExpanded={false}
          rowExpanderIconProps={DASHBOARD_ROW_EXPANDER_ICON_PROPS}
          rowExpanderButtonProps={(row) => ({
            'aria-label': row.getValue<string>('date'),
          })}
          getCellProps={(cell) => ({
            className: statementCellClassName(cell),
            'data-expanded': cell.row.getIsExpanded() || undefined,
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
      </GeneralLedgerDataTable>
    </FinancialSheet>
  );
}

export const GeneralLedgerTable = FF.pipe(
  GeneralLedgerTableInner,
  withDrawerActions,
);

const GeneralLedgerDataTable = styled.div`
  .table--finance {
    --bp6-table-inset-border-bottom-default: inset 0 0 0 0;
    --bp6-table-dark-cell-text-color: var(--color-datatable-constrant-text);
    color: var(--color-datatable-constrant-text);
    &:last-child {
      border-bottom: 1px solid var(--color-datatable-constrant-cell-border);
    }
  }

  /* Expanded accounts show their balances in the child rows. */
  .row_type--ACCOUNT[data-expanded]:not(.date) .${NS}-table-truncated-text {
    visibility: hidden;
  }

  .date:is(
      .row_type--ACCOUNT,
      .row_type--OPENING_BALANCE,
      .row_type--CLOSING_BALANCE
    ) {
    font-weight: 500;
    overflow: visible;
    z-index: 1;

    .${NS}-table-truncated-text {
      overflow: visible;
      pointer-events: none;
    }
  }

  .row_type--CLOSING_BALANCE {
    border-top: 1px solid var(--color-datatable-constrant-cell-border);
  }

  .amount:is(.row_type--OPENING_BALANCE, .row_type--CLOSING_BALANCE) {
    font-weight: 500;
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
