import { Classes } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import React from 'react';
import intl from 'react-intl-universal';
import {
  getAccountEntriesTotal,
  getEntryFieldKey,
  parseAmount,
} from '../BudgetForm/utils';
import type { BudgetFormValues, BudgetPeriod } from '../BudgetForm/types';
import type { BudgetAccountTreeRow } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { useCurrentOrganizationBaseCurrency } from '@/hooks/query';
import { formattedAmount, getColumnWidth, treeToList } from '@/utils';

const column = createColumnHelper<BP_TableFeatures, BudgetAccountTreeRow>();

interface BudgetDetailsAmountCellProps {
  accountId: number;
  period: BudgetPeriod;
  values: BudgetFormValues;
  currencyCode?: string;
}

/**
 * Read-only budget amount cell.
 */
function BudgetDetailsAmountCell({
  accountId,
  period,
  values,
  currencyCode,
}: BudgetDetailsAmountCellProps) {
  const amount = parseAmount(
    values.entries[getEntryFieldKey(accountId, period.key)],
  );

  return (
    <span className={'budget-entry-amount'}>
      {formattedAmount(amount, currencyCode, { noZero: true })}
    </span>
  );
}

interface BudgetDetailsRowTotalCellProps {
  accountId: number;
  periods: BudgetPeriod[];
  values: BudgetFormValues;
  currencyCode?: string;
}

/**
 * The total budgeted amount of the account row.
 */
function BudgetDetailsRowTotalCell({
  accountId,
  periods,
  values,
  currencyCode,
}: BudgetDetailsRowTotalCellProps) {
  const total = getAccountEntriesTotal(values, accountId, periods);

  return (
    <span className={'budget-account-total'}>
      {formattedAmount(total, currencyCode, { noZero: true })}
    </span>
  );
}

/**
 * Retrieves the read-only budget details table columns.
 */
export function useBudgetDetailsColumns(
  periods: BudgetPeriod[],
  values: BudgetFormValues,
  accountTree: BudgetAccountTreeRow[],
) {
  const currencyCode = useCurrentOrganizationBaseCurrency();

  return React.useMemo(() => {
    const rows: BudgetAccountTreeRow[] = treeToList(accountTree, {});
    const formattedRows = rows.map(({ name, account }) => ({
      name,
      code: account?.code ?? '',
      amounts: Object.fromEntries(
        periods.map((period) => [
          period.key,
          account
            ? formattedAmount(
                parseAmount(
                  values.entries[getEntryFieldKey(account.id, period.key)],
                ),
                currencyCode,
                { noZero: true },
              )
            : '',
        ]),
      ),
      total: account
        ? formattedAmount(
            getAccountEntriesTotal(values, account.id, periods),
            currencyCode,
            { noZero: true },
          )
        : '',
    }));
    const getColumnSize = (accessor: string, header: string, minWidth = 100) =>
      getColumnWidth(
        formattedRows,
        accessor,
        { magicSpacing: 12, minWidth },
        header,
      );

    return column.columns([
      column.accessor('name', {
        id: 'name',
        header: intl.get('budget.form.account'),
        size: getColumnSize('name', intl.get('budget.form.account'), 300),
      }),
      column.display({
        id: 'code',
        header: intl.get('budget.form.code'),
        size: getColumnSize('code', intl.get('budget.form.code'), 90),
        meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        cell: ({ row }) => row.original.account?.code,
      }),
      ...periods.map((period) =>
        column.display({
          id: period.key,
          header: period.label,
          size: getColumnSize(`amounts.${period.key}`, period.label),
          meta: {
            textAlign: 'right',
            tabularNums: true,
            bodyCellClassName: 'budget-entry-cell',
          },
          cell: ({ row }) =>
            row.original.account ? (
              <BudgetDetailsAmountCell
                accountId={row.original.account.id}
                period={period}
                values={values}
                currencyCode={currencyCode}
              />
            ) : null,
        }),
      ),
      column.display({
        id: 'total',
        header: intl.get('budget.form.total'),
        size: getColumnSize('total', intl.get('budget.form.total')),
        meta: {
          textAlign: 'right',
          tabularNums: true,
          bodyCellClassName: 'budget-total-cell',
        },
        cell: ({ row }) =>
          row.original.account ? (
            <BudgetDetailsRowTotalCell
              accountId={row.original.account.id}
              periods={periods}
              values={values}
              currencyCode={currencyCode}
            />
          ) : null,
      }),
    ]);
  }, [periods, values, accountTree, currencyCode]);
}
