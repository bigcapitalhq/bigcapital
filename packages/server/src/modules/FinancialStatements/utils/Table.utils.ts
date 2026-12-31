import { get, isEmpty } from 'lodash';
import {
  IColumnMapperMeta,
  ITableCell,
  ITableColumn,
  ITableData,
  ITableRow,
} from '../types/Table.types';

/**
 * Transform display values for a flat report without modifying its source rows.
 */
export const mapFlatTableCells = (
  table: ITableData,
  transform: (cell: ITableCell) => string,
): ITableData => ({
  ...table,
  rows: table.rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => ({ ...cell, value: transform(cell) })),
  })),
});

/**
 * Row types of the rows that close a group with its final amounts.
 */
const CLOSING_ROW_TYPES = ['TOTAL', 'CLOSING_BALANCE', 'CLOSING_ENTRY'];

/**
 * Detects whether the row closes its parent group, such as a total row.
 */
const isClosingRow = (row: ITableRow): boolean =>
  !!row.rowTypes?.some(
    /**
     * Detects whether the row type closes a group.
     */
    (rowType) => CLOSING_ROW_TYPES.includes(rowType),
  );

/**
 * Blanks the parent amounts that a closing row repeats in the same column, as
 * the webapp hides them on expanded rows. Amounts that differ are kept, and the
 * given rows are not modified.
 */
export const blankRepeatedParentAmounts = (rows: ITableRow[]): ITableRow[] =>
  rows.map(
    /**
     * Blanks the repeated amounts of the row and of its children.
     */
    (row) => {
      if (isEmpty(row.children)) return row;

      const closingRows = row.children.filter(isClosingRow);

      return {
        ...row,
        // The first cell is the row label. Cells are matched by position because
        // comparison columns can share the same key.
        cells: row.cells.map(
          /**
           * Blanks the amount cell when a closing row repeats its value.
           */
          (cell, index) =>
            index > 0 &&
            closingRows.some(
              /**
               * Detects whether the closing row has the same value in this column.
               */
              ({ cells }) => cells[index]?.value === cell.value,
            )
              ? { ...cell, value: '' }
              : cell,
        ),
        children: blankRepeatedParentAmounts(row.children),
      };
    },
  );

/**
 * Keep text fields literal when a spreadsheet opens the CSV.
 */
export const escapeCsvText = (value: string): string =>
  /^\s*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value;

export function tableMapper(
  data: object[],
  columns: IColumnMapperMeta[],
  rowsMeta,
): ITableRow[] {
  return data.map((object) => tableRowMapper(object, columns, rowsMeta));
}

function getAccessor(object, accessor) {
  return typeof accessor === 'function'
    ? accessor(object)
    : get(object, accessor);
}

export function tableRowMapper(
  object: object,
  columns: IColumnMapperMeta[],
  rowMeta,
): ITableRow {
  const cells = columns.map((column) => ({
    key: column.key,
    value: column.value
      ? column.value
      : getAccessor(object, column.accessor) || '',
  }));

  return {
    cells,
    ...rowMeta,
  };
}

/**
 * Builds a statement row with its stable identifier and display type.
 */
export function statementNodeRowMapper<Node extends { id: number | string }>(
  node: Node,
  columns: IColumnMapperMeta[],
  rowType: string,
): ITableRow {
  return tableRowMapper(node, columns, { id: node.id, rowTypes: [rowType] });
}

export interface IFlatTableColumn {
  key: string;
  label: string;
  cellIndex?: number;
}

/**
 * Composes the given column labels path into a single label, skipping
 * consecutive repeated labels (e.g. `Total - Total` becomes `Total`).
 * @param {string[]} labels - The column labels path.
 * @returns {string}
 */
function composeColumnLabel(labels: string[]): string {
  return labels
    .filter((label, index) => label && label !== labels[index - 1])
    .join(' - ');
}

/**
 * Flattens the given nested columns tree into leaf columns, composing the
 * parent labels into each leaf label (e.g. `Jan 2024 - Budget`).
 *
 * Report tables use nested columns for grouped headers, while the CSV/XLSX
 * exports need a flat list of leaf columns matching the row cells.
 * @param {ITableColumn[]} columns - The nested columns.
 * @param {string[]} parentLabels - The parent columns labels.
 * @returns {IFlatTableColumn[]}
 */
export function flattenTableColumns(
  columns: ITableColumn[],
  parentLabels: string[] = [],
): IFlatTableColumn[] {
  return columns.flatMap((column) => {
    const labels = [...parentLabels, column.label];

    if (column.children?.length) {
      return flattenTableColumns(column.children, labels);
    }
    return [
      {
        key: column.key,
        label: composeColumnLabel(labels),
        cellIndex: column.cellIndex,
      },
    ];
  });
}
