import {
  ITableCell,
  ITableColumn,
  ITableData,
  ITableRow,
} from '../types/Table.types';
import { FinancialTableStructure } from './FinancialTableStructure';
import { tableClassNames } from '../utils';
import { blankRepeatedParentAmounts } from '../utils/Table.utils';
import { Injectable } from '@nestjs/common';
import { ChromiumlyTenancy } from '../../ChromiumlyTenancy/ChromiumlyTenancy.service';
import {
  renderFinancialSheetTemplateHtml,
  TableColumn,
} from '@bigcapital/pdf-templates';
import { isNegativeAmount } from '@bigcapital/utils';

/**
 * Colours the cells marked as negative amounts when a report is printed with
 * "Show negative in red." on. The selector outranks the total-row colour
 * some reports set (`table tr.row-type--total td`), and the rule comes after
 * the report's own CSS.
 */
export const NegativeAmountPdfCss =
  'table tbody tr td.is-negative-amount { color: #ac2f33; }';

/**
 * Report columns that hold text (dates, accounts, references, descriptions),
 * whose values must never be coloured even when they look like an amount,
 * such as a reference "-5" or a description "(3)".
 */
const TEXT_COLUMN_KEYS = new Set([
  'date',
  'account',
  'account_name',
  'account_code',
  'reference_type',
  'reference_number',
  'ref_type',
  'description',
  'transaction_type',
  'transaction_number',
  'transaction_id',
  'transactionType',
  'transactionNumber',
]);

/**
 * Detects whether a report cell is a negative amount. The first cell of a row
 * is always its label (account, customer, item…), so it never is.
 * @param {ITableCell} cell - The table cell.
 * @param {number} index - The cell index in its row.
 * @returns {boolean}
 */
const isNegativeAmountCell = (cell: ITableCell, index: number): boolean =>
  index > 0 && !TEXT_COLUMN_KEYS.has(cell.key) && isNegativeAmount(cell.value);

@Injectable()
export class TableSheetPdf {
  /**
   * @param {ChromiumlyTenancy} chromiumlyTenancy - The chromiumly tenancy service.
   */
  constructor(private readonly chromiumlyTenancy: ChromiumlyTenancy) {}

  /**
   * Converts the table data into a PDF format.
   * @param {ITableData} table - The table data to be converted.
   * @param {string} organizationName - The organization name.
   * @param {string} sheetName - The name of the sheet.
   * @param {string} sheetDate - The date of the sheet.
   * @param {string} customCSS - Optional custom CSS to inject.
   * @param {boolean} showNegativeInRed - Whether to show negative amounts in red.
   * @returns A promise that resolves with the PDF conversion result.
   */
  public async convertToPdf(
    table: ITableData,
    organizationName: string,
    sheetName: string,
    sheetDate: string,
    customCSS?: string,
    showNegativeInRed?: boolean,
  ): Promise<Buffer> {
    // Prepare columns and rows for PDF conversion
    const columns = this.tablePdfColumns(table.columns);
    const rows = this.tablePdfRows(table.rows);
    const landscape = this.countLeafColumns(columns) > 4;
    const markNegatives = showNegativeInRed === true;

    // Generate HTML content from the React template
    const htmlContent = renderFinancialSheetTemplateHtml({
      organizationName,
      sheetName,
      sheetDate,
      table: {
        columns,
        rows: rows.map((row) => ({
          cells: markNegatives
            ? row.cells.map((cell, index) =>
                isNegativeAmountCell(cell, index)
                  ? { ...cell, classNames: 'is-negative-amount' }
                  : cell,
              )
            : row.cells,
          classNames: row.classNames.join(' '),
        })),
      },
      customCSS: markNegatives
        ? [customCSS, NegativeAmountPdfCss].filter(Boolean).join('\n')
        : customCSS,
    });
    // Convert the HTML content to PDF
    return this.chromiumlyTenancy.convertHtmlContent(htmlContent, {
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      landscape,
    });
  }

  /**
   * Converts the table columns to pdf columns.
   *
   * Keeps the column tree: report tables nest the comparison and percentage
   * columns under a parent column (for example the Balance Sheet and
   * Profit/Loss `total` column), and the PDF template renders them as grouped
   * sub-headers.
   * @param {ITableColumn[]} columns
   * @returns {TableColumn[]}
   */
  private tablePdfColumns = (columns: ITableColumn[]): TableColumn[] => {
    return columns.map((column) => ({
      key: column.key,
      label: column.label,
      style: (column as any).style, // style may be added during transformation
      ...(column.children?.length
        ? { children: this.tablePdfColumns(column.children) }
        : {}),
    }));
  };

  /**
   * Counts the columns a row has a cell for, walking the column tree. Used to
   * decide the page orientation since child columns widen the table too.
   * @param {TableColumn[]} columns
   * @returns {number}
   */
  private countLeafColumns = (columns: TableColumn[]): number => {
    return columns.reduce(
      (count, column) =>
        count +
        (column.children?.length ? this.countLeafColumns(column.children) : 1),
      0,
    );
  };

  /**
   * Converts the table rows to pdf rows.
   * @param {ITableRow[]} rows - The table rows to be converted.
   * @returns {Array<ITableRow & { classNames: string[] }>} - The converted table rows.
   */
  private tablePdfRows = (
    rows: ITableRow[],
  ): Array<ITableRow & { classNames: string[] }> => {
    const flatNestedTreeRows = (rows: ITableRow[]): ITableRow[] =>
      FinancialTableStructure.flatNestedTree(rows, {
        nestedPrefix: '<span style="padding-left: 15px;"></span>',
      });
    return tableClassNames(
      flatNestedTreeRows(blankRepeatedParentAmounts(rows)),
    );
  };
}
