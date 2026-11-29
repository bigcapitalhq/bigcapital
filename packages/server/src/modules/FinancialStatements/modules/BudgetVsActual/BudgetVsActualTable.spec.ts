import { BudgetVsActualTable } from './BudgetVsActualTable';
import { ITableColumn } from '../../types/Table.types';
import {
  IBudgetVsActualCell,
  IBudgetVsActualQuery,
  IBudgetVsActualReportData,
} from './BudgetVsActual.types';

const i18n = { t: (key: string) => key } as any;

const makeCell = (budget: number, actual: number): IBudgetVsActualCell => {
  const difference = actual - budget;
  const differencePercentage = budget !== 0 ? difference / budget : 0;

  return {
    budget,
    formattedBudget: `${budget}`,
    actual,
    formattedActual: `${actual}`,
    difference,
    formattedDifference: `${difference}`,
    differencePercentage,
    formattedDifferencePercentage: `${differencePercentage}`,
  };
};

const reportData: IBudgetVsActualReportData = {
  periods: [
    {
      key: '2024-01',
      label: 'Jan 2024',
      fromDate: '2024-01-01',
      toDate: '2024-01-31',
    },
    {
      key: '2024-02',
      label: 'Feb 2024',
      fromDate: '2024-02-01',
      toDate: '2024-02-29',
    },
  ],
  accounts: [
    {
      accountId: 1,
      accountCode: '4000',
      accountName: 'Sales',
      accountType: 'income',
      cells: [makeCell(100, 120), makeCell(200, 180)],
      total: makeCell(300, 300),
    },
  ],
  totals: {
    periods: [makeCell(100, 120), makeCell(200, 180)],
    total: makeCell(300, 300),
  },
};

const getQuery = (overrides: Partial<IBudgetVsActualQuery> = {}) =>
  ({
    budgetId: 1,
    fromDate: '2024-01-01',
    toDate: '2024-02-29',
    displayColumnsBy: 'month',
    showDifference: false,
    showDifferencePercentage: false,
    ...overrides,
  }) as IBudgetVsActualQuery;

const getLeafColumns = (columns: ITableColumn[]): ITableColumn[] =>
  columns.flatMap((column) =>
    column.children?.length ? getLeafColumns(column.children) : [column],
  );

describe('BudgetVsActualTable', () => {
  it('groups the budget and actual columns under each period', () => {
    const table = new BudgetVsActualTable(reportData, getQuery(), i18n);
    const columns = table.tableColumns();

    expect(columns.map((column) => column.key)).toEqual([
      'account',
      'period-2024-01',
      'period-2024-02',
      'total',
    ]);

    expect(columns[1].label).toEqual('Jan 2024');
    expect(columns[1].children?.map((column) => column.key)).toEqual([
      'budget_2024-01',
      'actual_2024-01',
    ]);
    expect(columns[1].children?.map((column) => column.cellIndex)).toEqual([
      1, 2,
    ]);

    expect(columns[3].children?.map((column) => column.key)).toEqual([
      'total_budget',
      'total_actual',
    ]);
  });

  it('hides the difference columns by default', () => {
    const table = new BudgetVsActualTable(reportData, getQuery(), i18n);
    const leafKeys = getLeafColumns(table.tableColumns()).map(
      (column) => column.key,
    );

    expect(leafKeys).not.toContain('difference_2024-01');
    expect(leafKeys).not.toContain('difference_percentage_2024-01');
    expect(leafKeys).not.toContain('total_difference');
    expect(leafKeys).not.toContain('total_difference_percentage');
  });

  it('appends the difference columns to each period and the total group', () => {
    const table = new BudgetVsActualTable(
      reportData,
      getQuery({ showDifference: true, showDifferencePercentage: true }),
      i18n,
    );
    const columns = table.tableColumns();

    expect(columns[1].children?.map((column) => column.key)).toEqual([
      'budget_2024-01',
      'actual_2024-01',
      'difference_2024-01',
      'difference_percentage_2024-01',
    ]);
    expect(columns[3].children?.map((column) => column.key)).toEqual([
      'total_budget',
      'total_actual',
      'total_difference',
      'total_difference_percentage',
    ]);
  });

  it('keeps the row cells aligned with the leaf columns in both states', () => {
    const hiddenTable = new BudgetVsActualTable(reportData, getQuery(), i18n);
    const hiddenLeafKeys = getLeafColumns(hiddenTable.tableColumns()).map(
      (column) => column.key,
    );
    const hiddenRows = hiddenTable.tableData();

    expect(hiddenRows[0].cells.map((cell) => cell.key)).toEqual(hiddenLeafKeys);
    expect(
      hiddenRows[hiddenRows.length - 1].cells.map((cell) => cell.key),
    ).toEqual(hiddenLeafKeys);
    expect(hiddenRows[hiddenRows.length - 1].cells[0].value).toEqual(
      'budget_vs_actual.total',
    );

    const visibleTable = new BudgetVsActualTable(
      reportData,
      getQuery({ showDifference: true, showDifferencePercentage: true }),
      i18n,
    );
    const visibleLeafKeys = getLeafColumns(visibleTable.tableColumns()).map(
      (column) => column.key,
    );
    const visibleRows = visibleTable.tableData();

    expect(visibleRows[0].cells.map((cell) => cell.key)).toEqual(
      visibleLeafKeys,
    );
    expect(
      visibleRows[visibleRows.length - 1].cells.map((cell) => cell.key),
    ).toEqual(visibleLeafKeys);
  });
});
