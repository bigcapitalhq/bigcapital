import intl from 'react-intl-universal';
import styled from 'styled-components';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { dynamicColumns } from './dynamicColumns';
import type { ReconciliationStatusTableResponse } from '@bigcapital/sdk-ts';
import { FormattedMessage as T } from '@/components';
import { NS } from '@/constants/classes';

interface ReconciliationStatusTableProps {
  table: ReconciliationStatusTableResponse['table'];
}

/** Keeps each account's matching transactions between its opening and closing balances. */
export function ReconciliationStatusTable({
  table,
}: ReconciliationStatusTableProps) {
  const columns = useStatementColumns(table, dynamicColumns);

  return (
    <ReconciliationTable>
      {table.rows.length > 0 && (
        <p className={`${NS}-text-muted`}>
          <T id="report.reconciliation_status.balance_description" />
        </p>
      )}
      <FinancialStatementTable
        reportId="reconciliation-status"
        accountColumn="date"
        columns={columns}
        data={table.rows}
        enableSorting={false}
        enableGhostCells
        rowHeight={28}
        overscanRowCount={2}
        noResults={intl.get('report.reconciliation_status.no_accounts')}
      />
    </ReconciliationTable>
  );
}

const ReconciliationTable = styled.div`
  --color-reconciliation-cell-border: #ececec;

  .${NS}-dark & {
    --color-reconciliation-cell-border: var(--color-dark-gray4);
  }

  .td:not(.date, .row_type--ACCOUNT, .row_type--NO_TRANSACTIONS) {
    border-inline-start: 1px solid var(--color-reconciliation-cell-border);
  }

  /* These labels occupy the entire row, including when the date column is resized. */
  .date:is(.row_type--ACCOUNT, .row_type--NO_TRANSACTIONS) {
    min-width: 100%;
    z-index: 1;
  }

  .row_type--ACCOUNT,
  .row_type--OPENING_BALANCE,
  .row_type--CLOSING_BALANCE {
    font-weight: 500;
  }

  .row_type--ACCOUNT,
  .row_type--CLOSING_BALANCE {
    border-top: 1px solid var(--color-reconciliation-cell-border);
  }

  .row_type--NO_TRANSACTIONS {
    --bp6-table-dark-cell-text-color: var(--color-muted-text);
    color: var(--color-muted-text);
  }

  .td.${NS}-table-last-in-column {
    border-bottom: 1px solid var(--color-reconciliation-cell-border);
  }
`;
