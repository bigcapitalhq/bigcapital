import { cloneDeep } from 'lodash';
import * as xlsx from 'xlsx';
import { TableSheet } from './TableSheet';
import { ITableData, ITableRow } from '../types/Table.types';

/**
 * Builds a report row from its types, cell values and child rows.
 */
const row = (
  rowTypes: string[],
  values: string[],
  children?: ITableRow[],
): ITableRow => ({
  rowTypes,
  cells: values.map(
    /**
     * Builds the cell of the value, keyed by its column position.
     */
    (value, index) => ({ key: `column-${index}`, value }),
  ),
  ...(children ? { children } : {}),
});

/**
 * Builds a report table with a column for each cell of its first row.
 */
const tableOf = (rows: ITableRow[]): ITableData => ({
  columns: rows[0].cells.map(
    /**
     * Builds a column labelled by the key of the cell.
     */
    ({ key }) => ({ key, label: key }),
  ),
  rows,
});

/**
 * Exports the rows to CSV and returns the cells of each line below the header.
 */
const exportCsvRows = (rows: ITableRow[]): string[][] =>
  new TableSheet(tableOf(rows))
    .convertToCSV()
    .trimEnd()
    .split('\n')
    .slice(1)
    .map(
      /**
       * Splits the CSV line into its cells.
       */
      (line) => line.split(','),
    );

/**
 * Builds a nested statement with two periods and a percentage column, whose
 * groups each end with a total row repeating the group amounts.
 */
const statementRows = (): ITableRow[] => [
  row(
    ['ACCOUNTS'],
    ['Expenses', '$150.00', '$80.00', '100%'],
    [
      row(
        ['ACCOUNT'],
        ['Office', '150.00', '80.00', '100%'],
        [
          row(['ACCOUNT'], ['Stationery', '100.00', '30.00', '67%']),
          row(['TOTAL'], ['Total Office', '150.00', '80.00', '100%']),
        ],
      ),
      row(['TOTAL'], ['Total Expenses', '$150.00', '$80.00', '100%']),
    ],
  ),
];

/** The exported statement, with the group amounts only in their total rows. */
const exportedStatementRows = [
  ['Expenses', '', '', ''],
  ['      Office', '', '', ''],
  ['         Stationery', '100.00', '30.00', '67%'],
  ['         Total Office', '150.00', '80.00', '100%'],
  ['      Total Expenses', '$150.00', '$80.00', '100%'],
];

describe('TableSheet', () => {
  it('flattens the nested columns into composed header labels', () => {
    const table: ITableData = {
      columns: [
        { key: 'account', label: 'Account', cellIndex: 0 },
        {
          key: 'period-2024-01',
          label: 'Jan 2024',
          children: [
            { key: 'budget_2024-01', label: 'Budget', cellIndex: 1 },
            { key: 'actual_2024-01', label: 'Actual', cellIndex: 2 },
          ],
        },
        {
          key: 'total',
          label: 'Total',
          children: [
            { key: 'total_budget', label: 'Budget', cellIndex: 3 },
            { key: 'total_total', label: 'Total', cellIndex: 4 },
          ],
        },
      ],
      rows: [
        {
          cells: [
            { key: 'account', value: 'Sales' },
            { key: 'budget_2024-01', value: '$100.00' },
            { key: 'actual_2024-01', value: '$120.00' },
            { key: 'total_budget', value: '$100.00' },
            { key: 'total_total', value: '$120.00' },
          ],
        },
      ],
    };
    const header = new TableSheet(table).convertToCSV().split('\n')[0];

    expect(header).toContain('Jan 2024 - Budget');
    expect(header).toContain('Jan 2024 - Actual');
    expect(header).toContain('Total - Budget');
    expect(header).not.toContain('Total - Total');
  });

  it('keeps flat columns labels unchanged', () => {
    const table: ITableData = {
      columns: [
        { key: 'account', label: 'Account', cellIndex: 0 },
        { key: 'debit', label: 'Debit', cellIndex: 1 },
      ],
      rows: [
        {
          cells: [
            { key: 'account', value: 'Sales' },
            { key: 'debit', value: '$100.00' },
          ],
        },
      ],
    };
    const header = new TableSheet(table).convertToCSV().split('\n')[0];

    expect(header).toEqual('Account,Debit');
  });

  /**
   * Verifies that the exports blank the parent amounts a closing row repeats.
   */
  describe('parent amounts repeated by a closing row', () => {
    /** Every depth and amount column is blanked, and nothing else changes. */
    it('blanks them at every depth and in every amount column', () => {
      expect(exportCsvRows(statementRows())).toEqual(exportedStatementRows);
    });

    /** The XLSX export blanks the same cells as the CSV one. */
    it('blanks them in the XLSX export', () => {
      const sheet = new TableSheet(tableOf(statementRows()));
      const buffer = sheet.convertToBuffer(sheet.convertToXLSX(), 'xlsx');
      const worksheet = xlsx.read(buffer, { type: 'buffer' }).Sheets.Sheet1;
      const rows = xlsx.utils.sheet_to_json(worksheet, {
        header: 1,
        defval: '',
      });

      expect(rows.slice(1)).toEqual(exportedStatementRows);
    });

    /** Closing rows other than a plain total are recognised by any row type. */
    it.each([[['CLOSING_ENTRY']], [['NET_INCOME', 'TOTAL']]])(
      'blanks them when the closing row types are %j',
      (rowTypes) => {
        const rows = exportCsvRows([
          row(
            ['GROUP'],
            ['Parent', '100.00'],
            [row(rowTypes, ['End', '100.00'])],
          ),
        ]);

        expect(rows).toEqual([
          ['Parent', ''],
          ['      End', '100.00'],
        ]);
      },
    );

    /** A ledger account matches its own closing row, which is not the last. */
    it('blanks a ledger balance followed by a closing row with sub-accounts', () => {
      const rows = exportCsvRows([
        row(
          ['ACCOUNT'],
          ['Bank', '', '50.00'],
          [
            row(['OPENING_BALANCE'], ['Opening', '20.00', '20.00']),
            row(['TRANSACTION'], ['01 Jun 2025', '30.00', '50.00']),
            row(['CLOSING_BALANCE'], ['Closing Bank', '50.00', '50.00']),
            row(
              ['ACCOUNT'],
              ['Savings', '', '100.00'],
              [
                row(
                  ['CLOSING_BALANCE'],
                  ['Closing Savings', '100.00', '100.00'],
                ),
              ],
            ),
            row(['CLOSING_BALANCE'], ['With sub-accounts', '150.00', '150.00']),
          ],
        ),
      ]);

      expect(rows).toEqual([
        ['Bank', '', ''],
        ['      Opening', '20.00', '20.00'],
        ['      01 Jun 2025', '30.00', '50.00'],
        ['      Closing Bank', '50.00', '50.00'],
        ['      Savings', '', ''],
        ['         Closing Savings', '100.00', '100.00'],
        ['      With sub-accounts', '150.00', '150.00'],
      ]);
    });

    /** Cash flow sections hold a net income total before their own total. */
    it('blanks a section whose first total row has a different amount', () => {
      const rows = exportCsvRows([
        row(
          ['AGGREGATE'],
          ['Operating', '500.00'],
          [
            row(['NET_INCOME', 'TOTAL'], ['Net income', '300.00']),
            row(['ACCOUNT'], ['Receivable', '200.00']),
            row(['TOTAL'], ['Net cash', '500.00']),
          ],
        ),
      ]);

      expect(rows[0]).toEqual(['Operating', '']);
    });

    /** Each amount is compared only with the closing amount in its column. */
    it('keeps the amounts that differ from the closing row in the same column', () => {
      const rows = exportCsvRows([
        row(
          ['GROUP'],
          ['Assets', '150.00', '40.00', '70.00'],
          [row(['TOTAL'], ['Total Assets', '150.00', '70.00', '40.00'])],
        ),
      ]);

      expect(rows[0]).toEqual(['Assets', '', '40.00', '70.00']);
    });

    /** Comparison columns reuse the same cell key in every period. */
    it('compares by position when the periods repeat a column key', () => {
      const keys = ['name', 'previous_year', 'previous_year'];
      const rows = exportCsvRows([
        {
          rowTypes: ['ACCOUNTS'],
          cells: ['Income', '20.00', '20.00'].map(
            /**
             * Builds the cell of the value under the key of its column.
             */
            (value, index) => ({
              key: keys[index],
              value,
            }),
          ),
          children: [
            {
              rowTypes: ['TOTAL'],
              cells: ['Total Income', '20.00', '40.00'].map(
                /**
                 * Builds the cell of the value under the key of its column.
                 */
                (value, index) => ({
                  key: keys[index],
                  value,
                }),
              ),
            },
          ],
        },
      ]);

      expect(rows[0]).toEqual(['Income', '', '20.00']);
    });

    /** A label is kept even when the closing row has the same one. */
    it('keeps a label that equals the closing row label', () => {
      const rows = exportCsvRows([
        row(
          ['CUSTOMER'],
          ['Closing balance', '100.00'],
          [row(['CLOSING_BALANCE'], ['Closing balance', '100.00'])],
        ),
      ]);

      expect(rows[0]).toEqual(['Closing balance', '']);
    });

    /** Equal amounts in non-closing rows are not repeats, whatever the label. */
    it('keeps an amount equal only to ordinary child rows', () => {
      const rows = exportCsvRows([
        row(
          ['ACCOUNT'],
          ['Fuel', '100.00'],
          [
            row(['OPENING_BALANCE'], ['Opening balance', '100.00']),
            row(['ACCOUNT'], ['Total Energies', '100.00']),
            { ...row([], ['Untyped', '100.00']), rowTypes: undefined },
          ],
        ),
      ]);

      expect(rows[0]).toEqual(['Fuel', '100.00']);
    });

    /** A closing row of a nested group does not close the outer parent. */
    it('keeps an amount equal only to a closing row of a nested group', () => {
      const rows = exportCsvRows([
        row(
          ['GROUP'],
          ['Assets', '100.00'],
          [
            row(
              ['GROUP'],
              ['Cash', '100.00'],
              [row(['TOTAL'], ['Total Cash', '100.00'])],
            ),
          ],
        ),
      ]);

      expect(rows[0]).toEqual(['Assets', '100.00']);
    });

    /** A report with one customer has a grand total equal to that customer. */
    it('keeps the amount of a flat row followed by an equal grand total', () => {
      const rows = exportCsvRows([
        row(['CUSTOMER'], ['Acme', '100.00']),
        row(['TOTAL'], ['Total', '100.00']),
      ]);

      expect(rows).toEqual([
        ['Acme', '100.00'],
        ['Total', '100.00'],
      ]);
    });

    /** Inventory items have only a label cell, unlike their closing rows. */
    it('exports a parent with fewer cells than its closing row', () => {
      const [header, item, closing] = new TableSheet({
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'quantity', label: 'Quantity' },
        ],
        rows: [
          row(['ITEM'], ['Chair'], [row(['CLOSING_ENTRY'], ['Closing', '5'])]),
        ],
      })
        .convertToCSV()
        .split('\n');

      expect([header, item, closing]).toEqual([
        'Date,Quantity',
        'Chair,',
        '      Closing,5',
      ]);
    });

    /** The on-screen JSON shares the table, so exporting must not change it. */
    it('leaves the table unchanged and exports the same result again', () => {
      const table = tableOf(statementRows());
      const original = cloneDeep(table);
      const sheet = new TableSheet(table);
      const csv = sheet.convertToCSV();
      sheet.convertToXLSX();

      expect(table).toEqual(original);
      expect(sheet.convertToCSV()).toBe(csv);
    });
  });
});
