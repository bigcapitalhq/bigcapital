import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { Button, ButtonGroup, Checkbox } from '@blueprintjs/core';
import { PencilIcon, PlusIcon } from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import classNames from 'classnames';
import { useMemo, useState } from 'react';
import { formatAmount, formatStatementDate, rowErrors, t } from './statement';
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

/** Keep the full value available on hover as the table and preview change width. */
function CellText({
  children,
  className,
  detail,
}: {
  children: string;
  className?: string;
  detail?: string;
}) {
  return (
    <span
      className={classNames(styles.cellText, className)}
      title={detail ? children + ' · ' + detail : children}
    >
      {children}
    </span>
  );
}

/** Expose the specific validation issues and duplicate sources for each row. */
function RowStatus({ row, selected }: { row: Row; selected: boolean }) {
  const errors = rowErrors(row);
  return (
    <div className={styles.status}>
      {row.isDuplicate && (
        <CellText
          className={styles.warning}
          detail={row.duplicateReasons
            .map(
              /** Distinguish matches within the statement from existing bank feed entries. */
              (reason) =>
                t(reason === 'EXISTING_TRANSACTION' ? 'existing' : 'earlier'),
            )
            .join(' · ')}
        >
          {t('duplicate')}
        </CellText>
      )}
      {errors.map(
        /** Identify each blocking field even if several cells are unreadable. */
        (code) => (
          <CellText key={code} className={styles.danger}>
            {t(code)}
          </CellText>
        ),
      )}
      {row.warnings.map(
        /** Keep warnings visible without requiring unnecessary corrections. */
        (code) => (
          <CellText key={code} className={styles.warning}>
            {t(code)}
          </CellText>
        ),
      )}
      {!needsAttention(row) && (
        <CellText className={selected ? styles.success : styles.badge}>
          {t(selected ? 'ok' : 'skipped')}
        </CellText>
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

/** Match the compact bank feed and expand only for rows with multiple issues. */
function rowHeight({ transaction }: ReviewRow) {
  const count =
    rowErrors(transaction).length +
    transaction.warnings.length +
    Number(transaction.isDuplicate);
  return Math.max(34, 24 * count + 6);
}

/** Keep column widths fixed when the original document opens beside the table. */
function useStatementColumns() {
  return useMemo(
    /** Read live selections and handlers from the row without replacing the cell components. */
    () =>
      column.columns([
        column.display({
          id: 'include',
          size: 68,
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
          size: 100,
          meta: { tabularNums: true },
          /** Show ambiguous source dates until the reviewer supplies a valid date. */
          cell: ({ row, getValue }) => {
            const date = getValue();
            return (
              <CellText>
                {date
                  ? formatStatementDate(date)
                  : (row.original.transaction.rawData.date ?? '—')}
              </CellText>
            );
          },
        }),
        column.accessor('transaction.description', {
          id: 'description',
          header: t('description'),
          size: 350,
          /** Open the original on the selected transaction's first cited page. */
          cell: ({ row }) => {
            const { transaction, onPreview } = row.original;
            /** Preserve the source page when opening the document from a filtered list. */
            function preview() {
              onPreview(transaction);
            }
            return (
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
            );
          },
        }),
        column.accessor('transaction.referenceNo', {
          id: 'reference',
          header: t('reference'),
          size: 150,
          /** Show the reference independently of the transaction description. */
          cell: ({ getValue }) => <CellText>{getValue() || '—'}</CellText>,
        }),
        column.accessor('transaction.amount', {
          id: 'deposit',
          header: t('deposit'),
          size: 120,
          meta: { textAlign: 'right', tabularNums: true },
          /** Show money received only in the deposit column. */
          cell: ({ getValue }) => {
            const value = getValue();
            return value != null && value > 0 ? (
              <CellText>{formatAmount(value)}</CellText>
            ) : (
              '—'
            );
          },
        }),
        column.accessor('transaction.amount', {
          id: 'withdrawal',
          header: t('withdrawal'),
          size: 120,
          meta: { textAlign: 'right', tabularNums: true },
          /** Display the magnitude of payments while keeping the saved amount signed. */
          cell: ({ getValue }) => {
            const value = getValue();
            return value != null && value < 0 ? (
              <CellText>{formatAmount(-value)}</CellText>
            ) : (
              '—'
            );
          },
        }),
        column.display({
          id: 'status',
          header: t('status'),
          size: 200,
          /** Preserve individual validation, confidence and duplicate indicators. */
          cell: ({ row }) => (
            <RowStatus
              row={row.original.transaction}
              selected={row.original.selected}
            />
          ),
        }),
      ]),
    [],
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
  const columns = useStatementColumns();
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
                  {t(name, { count: groups[name].length })}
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
        <div className={styles.scroll} data-testId="statement-table">
          {editing === 'new' && (
            <StatementRowEditor onCancel={cancelEdit} saving={busy} />
          )}
          <BlueprintTable<ReviewRow>
            htmlProps={{
              className: 'table--finance ' + styles.table,
              'aria-label': t('review_title'),
            }}
            data={visible}
            columns={columns}
            getRowId={getRowId}
            getCellProps={cellProps}
            enableColumnResizing={false}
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
