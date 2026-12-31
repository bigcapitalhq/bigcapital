import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { useReportColumnSizing } from '../useReportColumnSizing';
import { useAuditLogContext } from './AuditLogProvider';
import type { AuditLogsResponse } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { FinancialSheet, IntersectionObserver } from '@/components';
import { NS } from '@/constants/classes';

type AuditLogRow = AuditLogsResponse['data'][number];

const column = createColumnHelper<BP_TableFeatures, AuditLogRow>();

/** Maps the audit log fields to localized columns with initial widths. */
function useAuditLogTableColumns() {
  return useMemo(
    () =>
      column.columns([
        column.accessor('createdAtFormatted', {
          header: intl.get('audit_log.col_time'),
          size: 225,
        }),
        column.accessor('userName', {
          header: intl.get('audit_log.col_user'),
          size: 187.5,
        }),
        column.accessor('action', {
          header: intl.get('audit_log.col_action'),
          size: 125,
        }),
        column.accessor('subject', {
          header: intl.get('audit_log.col_subject'),
          size: 150,
        }),
        column.accessor('summary', {
          header: intl.get('audit_log.col_summary'),
          size: 437.5,
        }),
        column.accessor('ip', {
          header: intl.get('audit_log.col_ip'),
          size: 150,
          cell: ({ getValue }) => getValue() || '—',
        }),
      ]),
    [],
  );
}

/** Renders the virtualized audit log and loads more entries at the end of the sheet. */
export function AuditLogTable() {
  const { auditLogs, hasNextPage, handleObserverInteract } =
    useAuditLogContext();
  const columns = useAuditLogTableColumns();
  const sizingProps = useReportColumnSizing();

  return (
    <FinancialSheet fullWidth currentDate={false}>
      <AuditLogDataTable>
        <BlueprintTable<AuditLogRow>
          htmlProps={{ className: 'table--finance' }}
          columns={columns}
          data={auditLogs}
          getRowId={(row) => String(row.id)}
          getCellProps={({ column, row }) => ({
            'data-testid':
              column.id === 'createdAtFormatted' ? 'audit-log-row' : undefined,
            title: column.id === 'summary' ? row.original.summary : undefined,
          })}
          enableRowHeader={false}
          {...sizingProps}
          enableSorting
          enableMultiSort={false}
          autoHeight
          enableRowVirtualization
          rowHeight={30}
          enableGhostCells
          overscanRowCount={2}
        />
        {!auditLogs.length && (
          <div className="no-results" role="status">
            No audit log entries found
          </div>
        )}
        {hasNextPage && (
          <IntersectionObserver onIntersect={handleObserverInteract} />
        )}
      </AuditLogDataTable>
    </FinancialSheet>
  );
}

const AuditLogDataTable = styled.div`
  --color-table-border-color: #ececec;
  border-bottom: 1px solid var(--color-table-border-color);

  .${NS}-dark & {
    --color-table-border-color: var(--color-dark-gray4);
  }

  .table--finance {
    --bp6-table-inset-border-bottom-default: inset 0 0 0 0;
    --bp6-table-cell-border-color: var(--color-table-border-color);
    --bp6-table-dark-cell-border-color: var(--color-table-border-color);
    --bp6-table-dark-cell-text-color: var(--color-light-gray1);
    color: #252a31;
  }

  .no-results {
    padding: 18px 20px;
    color: var(--color-datatable-no-results-text);
    font-size: 14px;
    text-align: center;
  }
`;
