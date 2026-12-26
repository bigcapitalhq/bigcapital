import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { Button, Intent } from '@blueprintjs/core';
import { TrashIcon } from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import { useFormikContext } from 'formik';
import { useEffect, useMemo } from 'react';
import intl from 'react-intl-universal';
import {
  createJournalTemplateLine,
  hasLineDetails,
  type JournalTemplateFormValues,
  type JournalTemplateLine,
} from './journalTemplateFormValues';
import type { AccountSelectModel } from '@/components/Accounts/AccountsMultiSelect';
import type { AccountsList } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import {
  FAccountsSuggestField,
  FInputGroup,
  FMoneyInputGroup,
  FSelect,
} from '@/components';
import { DATATYPES_LENGTH } from '@/constants/dataTypes';

const column = createColumnHelper<BP_TableFeatures, JournalTemplateLine>();

function lineLabel(field: string, index: number) {
  return intl.get('journal_template.line_field_label', {
    field,
    index: index + 1,
  });
}

function AccountCell({
  index,
  accounts,
}: {
  index: number;
  accounts: AccountSelectModel[];
}) {
  return (
    <FAccountsSuggestField
      name={`entries.${index}.accountId`}
      items={accounts}
      fill
      inputProps={{
        placeholder: intl.get('select_account'),
        'aria-label': lineLabel(intl.get('account'), index),
      }}
    />
  );
}

function SideCell({ index }: { index: number }) {
  const sideOptions = [
    { value: 'debit', text: intl.get('debit') },
    { value: 'credit', text: intl.get('credit') },
  ];

  return (
    <FSelect
      name={`entries.${index}.side`}
      items={sideOptions}
      valueAccessor="value"
      textAccessor="text"
      buttonProps={{
        type: 'button',
        minimal: true,
        small: true,
        alignText: 'left',
        'aria-label': lineLabel(
          intl.get('journal_template.debit_or_credit'),
          index,
        ),
      }}
      popoverProps={{ minimal: true }}
    />
  );
}

function AmountCell({
  index,
  field,
  side,
  currencyCode,
}: {
  index: number;
  field: 'debit' | 'credit';
  side: JournalTemplateLine['side'];
  currencyCode: string;
}) {
  const label = `${intl.get(field)} ${currencyCode}`;

  return (
    <FMoneyInputGroup
      name={`entries.${index}.${field}`}
      fill
      allowNegativeValue={false}
      decimalsLimit={3}
      placeholder={
        side === field
          ? intl.get('journal_template.enter_line_amount')
          : undefined
      }
      aria-label={lineLabel(label, index)}
    />
  );
}

function NoteCell({ index }: { index: number }) {
  return (
    <FInputGroup
      name={`entries.${index}.note`}
      fill
      maxLength={DATATYPES_LENGTH.STRING}
      placeholder={intl.get('note')}
      aria-label={lineLabel(intl.get('note'), index)}
    />
  );
}

function RemoveLineCell({ index }: { index: number }) {
  const { values, setFieldValue } =
    useFormikContext<JournalTemplateFormValues>();
  const isLastBlankLine =
    index === values.entries.length - 1 &&
    !hasLineDetails(values.entries[index]);
  const disabled = values.entries.length <= 2 || isLastBlankLine;

  return (
    <Button
      type="button"
      minimal
      small
      intent={Intent.DANGER}
      icon={<TrashIcon />}
      disabled={disabled}
      aria-label={intl.get('make_journal.entries.remove_row')}
      onClick={() =>
        void setFieldValue(
          'entries',
          values.entries.filter((_entry, entryIndex) => entryIndex !== index),
        )
      }
    />
  );
}

function useAutoAddLine() {
  const { values, setFieldValue } =
    useFormikContext<JournalTemplateFormValues>();
  const lastLine = values.entries[values.entries.length - 1];

  useEffect(() => {
    if (lastLine && hasLineDetails(lastLine)) {
      void setFieldValue('entries', [
        ...values.entries,
        createJournalTemplateLine(),
      ]);
    }
  }, [lastLine, values.entries, setFieldValue]);
}

function useAccountOptions(
  accounts: AccountsList,
  entries: JournalTemplateLine[],
): AccountSelectModel[] {
  const accountIdsKey = entries
    .map(({ accountId }) => String(accountId))
    .join(',');

  return useMemo(() => {
    const knownIds = new Set(accounts.map(({ id }) => id));
    const missingAccountIds = [
      ...new Set(
        accountIdsKey
          .split(',')
          .filter(Boolean)
          .map(Number)
          .filter((accountId) => !knownIds.has(accountId)),
      ),
    ];
    const missingAccounts = missingAccountIds.map((accountId) => ({
      id: accountId,
      name: intl.get('journal_template.unavailable_option', {
        id: accountId,
      }),
      code: '',
    }));

    return [...accounts, ...missingAccounts];
  }, [accounts, accountIdsKey]);
}

interface JournalTemplateFormEntriesTableProps {
  accounts: AccountsList;
  currencyCode: string;
}

export function JournalTemplateFormEntriesTable({
  accounts,
  currencyCode,
}: JournalTemplateFormEntriesTableProps) {
  const { values } = useFormikContext<JournalTemplateFormValues>();
  const { enterAmount, entries } = values;
  const accountOptions = useAccountOptions(accounts, entries);
  useAutoAddLine();

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'accountId',
          header: intl.get('account'),
          size: 260,
          cell: ({ row }) => (
            <AccountCell index={row.index} accounts={accountOptions} />
          ),
        }),
        ...(enterAmount
          ? [
              column.display({
                id: 'debit',
                header: intl.get('debit_currency', { currency: currencyCode }),
                size: 135,
                meta: { textAlign: 'end' as const, tabularNums: true },
                cell: ({ row }) => (
                  <AmountCell
                    index={row.index}
                    field="debit"
                    side={row.original.side}
                    currencyCode={currencyCode}
                  />
                ),
              }),
              column.display({
                id: 'credit',
                header: intl.get('credit_currency', { currency: currencyCode }),
                size: 135,
                meta: { textAlign: 'end' as const, tabularNums: true },
                cell: ({ row }) => (
                  <AmountCell
                    index={row.index}
                    field="credit"
                    side={row.original.side}
                    currencyCode={currencyCode}
                  />
                ),
              }),
            ]
          : [
              column.display({
                id: 'side',
                header: intl.get('journal_template.debit_or_credit'),
                size: 140,
                cell: ({ row }) => <SideCell index={row.index} />,
              }),
            ]),
        column.display({
          id: 'note',
          header: intl.get('note'),
          size: 280,
          cell: ({ row }) => <NoteCell index={row.index} />,
        }),
        column.display({
          id: 'actions',
          size: 52,
          meta: { textAlign: 'center' as const },
          cell: ({ row }) => <RemoveLineCell index={row.index} />,
        }),
      ]),
    [accountOptions, currencyCode, enterAmount],
  );

  const defaultColumn = useMemo(
    () => ({
      meta: {
        verticalAlign: 'middle' as const,
      },
    }),
    [],
  );

  return (
    <BlueprintTable<JournalTemplateLine>
      columns={columns}
      data={entries}
      defaultColumn={defaultColumn}
      getRowId={(row) => row.key}
      enableRowHeader={false}
      enableCellHover
      autoHeight
      rowHeight={44}
      columnHeaderHeight={36}
    />
  );
}
