import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { Button, ButtonGroup, Checkbox } from '@blueprintjs/core';
import { PencilIcon, PlusIcon } from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useMeasure } from 'react-use';
import { formatAmount, rowErrors, t } from './statement';
import styles from './Statement.module.scss';
import { StatementRowEditor, StatementRowForm } from './StatementRowEditor';
import type {
  BankStatementDraftRowDto,
  BankStatementRowEditDto,
} from '@bigcapital/sdk-ts';
import type {
  BP_TableFeatures,
  BP_TableProps,
} from '@bigcapitalhq/blueprintjs-react-table';
import { getRowId } from '@/components/Datatable/blueprintTable';

type Row = BankStatementDraftRowDto;
export type EditingRow = number | 'new' | null;

interface TableProps {
  rows: Row[];
  confirmed: ReadonlySet<number>;
  editing: EditingRow;
  onEdit: (id: EditingRow) => void;
  onSave: (edit: BankStatementRowEditDto) => void;
  onToggle: (row: Row) => void;
  onPreview: (row: Row) => void;
  busy: boolean;
  savingEdit?: BankStatementRowEditDto;
  previewing: boolean;
}

/** Flag unresolved cells, weak evidence and rows with a suspected match. */
function needsAttention(row: Row) {
  return (
    rowErrors(row).length > 0 || row.warnings.length > 0 || row.isDuplicate
  );
}

/** Expose the specific validation issues and duplicate sources for each row. */
function RowStatus({ row, selected }: { row: Row; selected: boolean }) {
  const errors = rowErrors(row);
  return (
    <div className={styles.status}>
      {row.isDuplicate && (
        <span
          className={styles.warning}
          title={row.duplicateReasons
            .map(
              /** Distinguish matches within the statement from existing bank feed entries. */
              (reason) =>
                t(reason === 'EXISTING_TRANSACTION' ? 'existing' : 'earlier'),
            )
            .join(' · ')}
        >
          {t('duplicate')}
        </span>
      )}
      {errors.map(
        /** Identify each blocking field even if several cells are unreadable. */
        (code) => (
          <span key={code} className={styles.danger}>
            {t(code)}
          </span>
        ),
      )}
      {row.warnings.map(
        /** Keep warnings visible without requiring unnecessary corrections. */
        (code) => (
          <span key={code} className={styles.warning}>
            {t(code)}
          </span>
        ),
      )}
      {!needsAttention(row) && (
        <span className={selected ? styles.success : styles.badge}>
          {t(selected ? 'ok' : 'skipped')}
        </span>
      )}
    </div>
  );
}

type ReviewRow = {
  id: number;
  transaction: Row;
  selected: boolean;
  locked: boolean;
  onToggle: TableProps['onToggle'];
  onPreview: TableProps['onPreview'];
};

const column = createColumnHelper<BP_TableFeatures, ReviewRow>();

/** Reserve space for every issue so an unreadable row never hides a blocking error. */
function rowHeight({ transaction }: ReviewRow) {
  const count =
    rowErrors(transaction).length +
    transaction.warnings.length +
    Number(transaction.isDuplicate);
  return Math.max(52, 24 * count + 6);
}

/** Keep the description flexible when the private document opens beside the table. */
function useStatementColumns(width: number) {
  const actions = 68;
  const date = 110;
  const amount = Math.max(120, Math.floor(width * 0.15));
  const status = Math.max(180, Math.floor(width * 0.22));
  const description = Math.max(
    138,
    Math.floor(width) - actions - date - amount * 2 - status,
  );

  return useMemo(
    /** Read live selections and handlers from the row without replacing the cell components. */
    () =>
      column.columns([
        column.display({
          id: 'include',
          size: actions,
          enableResizing: false,
          meta: { verticalAlign: 'middle', textAlign: 'center' },
          /** Confirm repeats individually and keep bulk actions away from the review selection. */
          cell: ({ row }) => {
            const { transaction, selected, locked, onToggle } = row.original;
            /** Save an exclusion or explicitly confirm this row's possible duplicate. */
            function toggle() {
              onToggle(transaction);
            }
            return (
              <Checkbox
                className={styles.checkbox}
                aria-label={t(
                  transaction.isDuplicate ? 'include_duplicate' : 'include',
                  { number: transaction.rowIndex + 1 },
                )}
                checked={selected}
                disabled={locked}
                onChange={toggle}
              />
            );
          },
        }),
        column.accessor('transaction.date', {
          id: 'date',
          header: t('date'),
          size: date,
          meta: { tabularNums: true },
          /** Show ambiguous source dates until the reviewer supplies a valid date. */
          cell: ({ row, getValue }) =>
            getValue() ?? row.original.transaction.rawData.date ?? '—',
        }),
        column.accessor('transaction.description', {
          id: 'description',
          header: t('description'),
          size: description,
          /** Open the original on the selected transaction's first cited page. */
          cell: ({ row }) => {
            const { transaction, onPreview } = row.original;
            /** Preserve the source page when opening the document from a filtered list. */
            function preview() {
              onPreview(transaction);
            }
            return (
              <>
                <button
                  type="button"
                  className={styles.rowLink}
                  onClick={preview}
                  title={[t('original'), transaction.description]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  {transaction.description || '—'}
                </button>
                {transaction.referenceNo && (
                  <small title={transaction.referenceNo}>
                    {transaction.referenceNo}
                  </small>
                )}
              </>
            );
          },
        }),
        column.accessor('transaction.amount', {
          id: 'deposit',
          header: t('deposit'),
          size: amount,
          meta: { textAlign: 'right', tabularNums: true },
          /** Show money received only in the deposit column. */
          cell: ({ getValue }) => {
            const value = getValue();
            return value != null && value > 0 ? formatAmount(value) : '—';
          },
        }),
        column.accessor('transaction.amount', {
          id: 'withdrawal',
          header: t('withdrawal'),
          size: amount,
          meta: { textAlign: 'right', tabularNums: true },
          /** Display the magnitude of payments while keeping the saved amount signed. */
          cell: ({ getValue }) => {
            const value = getValue();
            return value != null && value < 0 ? formatAmount(-value) : '—';
          },
        }),
        column.display({
          id: 'status',
          header: t('status'),
          size: status,
          /** Preserve individual validation, confidence and duplicate indicators. */
          cell: ({ row }) => (
            <RowStatus
              row={row.original.transaction}
              selected={row.original.selected}
            />
          ),
        }),
      ]),
    [amount, description, status],
  );
}

/** Review statement rows in source order with one controlled correction panel. */
export function StatementTable({
  rows,
  confirmed,
  editing,
  onEdit,
  onSave,
  onToggle,
  onPreview,
  busy,
  savingEdit,
  previewing,
}: TableProps) {
  const [filter, setFilter] = useState<'all' | 'attention' | 'duplicates'>(
    'all',
  );
  const [measureTable, { width }] = useMeasure<HTMLDivElement>();
  const columns = useStatementColumns(width);
  const groups = useMemo(
    /** Keep filtering local to the current revision. */
    () => ({
      all: rows,
      attention: rows.filter(needsAttention),
      duplicates: rows.filter(
        /** Include confirmed repeats so users can reverse their decision. */
        (row) => row.isDuplicate,
      ),
    }),
    [rows],
  );
  const locked = busy || editing !== null;
  const active =
    typeof editing === 'number'
      ? (rows.find(
          /** Match by persistent ID even when a filter changes the displayed index. */
          (row) => row.id === editing,
        ) ?? null)
      : editing;
  const visible = useMemo(
    /** Preserve the original row ID and show pending exclusions immediately. */
    () =>
      groups[filter].map(
        /** Bind this transaction to the review without mutating its saved fields. */
        (transaction): ReviewRow => ({
          id: transaction.id,
          transaction,
          selected:
            savingEdit?.id === transaction.id &&
            savingEdit.isExcluded !== undefined
              ? !savingEdit.isExcluded
              : transaction.isSelected || confirmed.has(transaction.id),
          locked,
          onToggle,
          onPreview,
        }),
      ),
    [groups, filter, savingEdit, confirmed, locked, onToggle, onPreview],
  );

  /** Use the built-in row expander as the edit button and keep the editor under the source row. */
  const editButton: BP_TableProps<ReviewRow>['rowExpanderButtonProps'] = ({
    original,
  }) => {
    const label = t('edit', { number: original.transaction.rowIndex + 1 });
    return {
      'aria-label': label,
      title: label,
      disabled: locked,
      /** Avoid a second, uncontrolled expansion while editing this row. */
      onClick(event) {
        event.preventDefault();
        onEdit(original.id);
        if (previewing) onPreview(original.transaction);
      },
    };
  };

  /** Apply review flags to each cell in the virtual grid. */
  const cellProps: BP_TableProps<ReviewRow>['getCellProps'] = ({
    column,
    row,
  }) => {
    const { id, transaction, selected } = row.original;
    return {
      'data-testId':
        column.id === 'description' ? 'statement-row-' + id : undefined,
      'data-invalid': selected && rowErrors(transaction).length > 0,
      'data-selected': selected,
      'data-editing': editing === id,
    };
  };

  /** Show the editor above the list so a missing row can be added even to an empty scan. */
  function addRow() {
    setFilter('all');
    onEdit('new');
  }
  /** Return to the saved values without a write. */
  function cancelEdit() {
    onEdit(null);
  }
  return (
    <>
      <div className={styles.toolbar}>
        <ButtonGroup minimal>
          {(['all', 'attention', 'duplicates'] as const).map(
            /** Filter locally so switching views never clears saved decisions. */
            (name) => {
              /** Apply this filter to the current draft. */
              function choose() {
                setFilter(name);
              }
              return (
                <Button
                  key={name}
                  small
                  active={filter === name}
                  disabled={locked}
                  onClick={choose}
                >
                  {t(name)} ({groups[name].length})
                </Button>
              );
            },
          )}
        </ButtonGroup>
        <Button small icon={<PlusIcon />} onClick={addRow} disabled={locked}>
          {t('add')}
        </Button>
      </div>
      <StatementRowForm active={active} onSave={onSave}>
        {editing === 'new' && (
          <StatementRowEditor onCancel={cancelEdit} saving={busy} />
        )}

        <div
          className={styles.scroll}
          ref={measureTable}
          data-testId="statement-table"
        >
          <BlueprintTable<ReviewRow>
            htmlProps={{
              className: 'table--finance ' + styles.table,
              'aria-label': t('review_title'),
            }}
            data={visible}
            columns={columns}
            getRowId={getRowId}
            getCellProps={cellProps}
            enableRowHeader={false}
            enableRowHover
            selectionModes={[]}
            enableSorting={false}
            rowHeights={visible.map(rowHeight)}
            autoHeight
            enableRowVirtualization
            autoResetExpanded={false}
            expandedRows={
              typeof editing === 'number' ? { [editing]: true } : {}
            }
            rowExpanderButtonProps={editButton}
            rowExpanderIconProps={{ icon: <PencilIcon /> }}
            rowDetailHeight={270}
            renderRowDetail={
              /** Save the correction against the original row, independent of the active filter. */
              ({ original }) => (
                <StatementRowEditor
                  key={original.id}
                  row={original.transaction}
                  saving={busy}
                  onCancel={cancelEdit}
                />
              )
            }
          />
          {!visible.length && (
            <div className={styles.empty}>
              {t(rows.length ? 'no_matches' : 'empty')}
            </div>
          )}
        </div>
      </StatementRowForm>
    </>
  );
}
