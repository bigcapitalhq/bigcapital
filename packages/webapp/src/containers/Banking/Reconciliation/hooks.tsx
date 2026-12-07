import { Classes, Tag } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import type { BankReconciliationResponse } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import {
  formatReconciliationDate,
  formatReconciliationPeriod,
  getReconciliationStatusLabel,
  getStatusIntent,
} from '@/containers/CashFlow/AccountTransactions/Reconciliation/utils';

export type ReconciliationTableRow = BankReconciliationResponse;

const column = createColumnHelper<BP_TableFeatures, ReconciliationTableRow>();

/**
 * Reconciliations list table columns.
 *
 * Column ids match the API sort whitelist
 * (`BANK_RECONCILIATION_SORT_COLUMNS` on the server).
 */
export function useReconciliationsTableColumns() {
  return useMemo(
    () =>
      column.columns([
        column.accessor((row) => row.reconciledAt ?? '', {
          id: 'reconciled_at',
          header: intl.get('report.reconciliation_status.reconciled'),
          size: 200,
          cell: ({ row }) =>
            formatReconciliationDate(row.original.reconciledAt) || '—',
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        }),
        column.accessor((row) => row.endDate, {
          id: 'period',
          header: intl.get('banking.reconciliation.period_title'),
          size: 260,
          cell: ({ row }) =>
            formatReconciliationPeriod(
              row.original.startDate,
              row.original.endDate,
            ),
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        }),
        column.accessor('endingBalance', {
          id: 'ending_balance',
          header: intl.get('banking.reconciliation.closing_balance'),
          size: 260,
          cell: ({ row }) => row.original.formattedEndingBalance || '—',
          meta: { textAlign: 'right', bodyCellClassName: 'numeric-cell' },
        }),
        column.accessor('status', {
          id: 'status',
          header: intl.get('status'),
          size: 130,
          cell: ({ row }) => (
            <Tag minimal intent={getStatusIntent(row.original.status)}>
              {getReconciliationStatusLabel(row.original.status)}
            </Tag>
          ),
        }),
      ]),
    [],
  );
}
