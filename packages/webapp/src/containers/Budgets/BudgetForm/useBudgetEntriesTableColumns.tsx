import { BP_EditableCell as EditableCell } from '@bigcapitalhq/blueprintjs-react-table';
import { Classes, Text } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import { useFormikContext } from 'formik';
import React from 'react';
import intl from 'react-intl-universal';
import styles from './BudgetEntriesTable.module.scss';
import { getAccountEntriesTotal, getEntryFieldKey } from './utils';
import type { BudgetFormValues, BudgetPeriod } from './types';
import type { BudgetAccountTreeRow } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { FInputGroup } from '@/components';
import { useCurrentOrganizationBaseCurrency } from '@/hooks/query';
import { formattedAmount } from '@/utils';

const column = createColumnHelper<BP_TableFeatures, BudgetAccountTreeRow>();

interface BudgetAmountCellProps {
  accountId: number;
  accountName: string;
  period: BudgetPeriod;
}

/**
 * Editable budget amount cell.
 */
function BudgetAmountCell({
  accountId,
  accountName,
  period,
}: BudgetAmountCellProps) {
  const { values, setFieldValue } = useFormikContext<BudgetFormValues>();
  const entryKey = getEntryFieldKey(accountId, period.key);
  const fieldName = `entries.${entryKey}`;
  const label = `${accountName} ${period.label}`;
  const amount = values.entries[entryKey] ?? '';
  const displayAmount = amount || '0';

  return (
    <EditableCell
      value={amount}
      className={amount ? undefined : Classes.TEXT_MUTED}
      aria-label={`${label} ${displayAmount}`}
      onConfirm={(value) => setFieldValue(fieldName, value)}
      renderEditor={({ value, onChange }) => (
        <FInputGroup
          name={fieldName}
          value={value}
          autoComplete={'off'}
          placeholder={'0'}
          aria-label={label}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      )}
    >
      {displayAmount}
    </EditableCell>
  );
}

interface BudgetRowTotalCellProps {
  accountId: number;
  periods: BudgetPeriod[];
  currencyCode?: string;
}

/**
 * The total budgeted amount of the account row.
 */
function BudgetRowTotalCell({
  accountId,
  periods,
  currencyCode,
}: BudgetRowTotalCellProps) {
  const { values } = useFormikContext<BudgetFormValues>();
  const total = getAccountEntriesTotal(values, accountId, periods);

  return (
    <span className={'budget-account-total'}>
      {formattedAmount(total, currencyCode, { noZero: true })}
    </span>
  );
}

export function useBudgetEntriesTableColumns(
  periods: BudgetPeriod[],
  onAutoFill: (row: BudgetAccountTreeRow) => void,
) {
  const currencyCode = useCurrentOrganizationBaseCurrency();

  return React.useMemo(
    () =>
      column.columns([
        column.accessor('name', {
          id: 'name',
          header: intl.get('budget.form.account'),
          size: 270,
          cell: ({ row, getValue }) =>
            row.original.account ? (
              <span className={styles.accountNameCell}>
                <Text ellipsize tagName={'span'}>
                  {getValue()}
                </Text>
                <button
                  type={'button'}
                  className={styles.autoFill}
                  aria-haspopup={'dialog'}
                  aria-label={intl.get('budget.form.auto_fill.title', {
                    account: row.original.name,
                  })}
                  onClick={() => onAutoFill(row.original)}
                >
                  {intl.get('budget.form.auto_fill.button')}
                </button>
              </span>
            ) : (
              getValue()
            ),
        }),
        column.display({
          id: 'code',
          header: intl.get('budget.form.code'),
          size: 90,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
          cell: ({ row }) => row.original.account?.code,
        }),
        ...periods.map((period) =>
          column.display({
            id: period.key,
            header: period.label,
            size: 130,
            meta: {
              textAlign: 'right',
              tabularNums: true,
              bodyCellClassName: 'budget-entry-cell',
            },
            cell: ({ row }) =>
              row.original.account ? (
                <BudgetAmountCell
                  accountId={row.original.account.id}
                  accountName={row.original.name}
                  period={period}
                />
              ) : null,
          }),
        ),
        column.display({
          id: 'total',
          header: intl.get('budget.form.total'),
          size: 140,
          meta: {
            textAlign: 'right',
            tabularNums: true,
            bodyCellClassName: 'budget-total-cell',
          },
          cell: ({ row }) =>
            row.original.account ? (
              <BudgetRowTotalCell
                accountId={row.original.account.id}
                periods={periods}
                currencyCode={currencyCode}
              />
            ) : null,
        }),
      ]),
    [periods, currencyCode, onAutoFill],
  );
}
