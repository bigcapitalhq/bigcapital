import { TableSheet } from './TableSheet';
import { ITableData } from '../types/Table.types';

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
});
