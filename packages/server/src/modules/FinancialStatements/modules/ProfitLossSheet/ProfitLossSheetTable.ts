import { flow } from 'fp-ts/function';
import { ifElse, unless, when } from '@/common/fp';
import { isEmpty } from 'lodash';
import {
  IProfitLossSheetQuery,
  ProfitLossNodeType,
  ProfitLossSheetRowType,
  IProfitLossSheetNode,
} from './ProfitLossSheet.types';
import {
  ITableColumn,
  ITableColumnAccessor,
  ITableRow,
} from '../../types/Table.types';
import { ProfitLossSheetBase } from './ProfitLossSheetBase';
import { ProfitLossSheetTablePercentage } from './ProfitLossSheetTablePercentage';
import { ProfitLossSheetQuery } from './ProfitLossSheetQuery';
import { ProfitLossTablePreviousPeriod } from './ProfitLossTablePreviousPeriod';
import { ProfitLossTablePreviousYear } from './ProfitLossTablePreviousYear';
import { ProfitLossSheetTableDatePeriods } from './ProfitLossSheetTableDatePeriods';
import { I18nService } from 'nestjs-i18n';
import { FinancialSheetStructure } from '../../common/FinancialSheetStructure';
import { FinancialTable } from '../../common/FinancialTable';
import { statementNodeRowMapper } from '../../utils/Table.utils';
import { PROFIT_LOSS_COLUMN_KEYS } from '../../common/constants/tableColumnKeys';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '../../common/FinancialSheet';

const rowTypes: Record<
  IProfitLossSheetNode['nodeType'],
  ProfitLossSheetRowType
> = {
  [ProfitLossNodeType.ACCOUNTS]: ProfitLossSheetRowType.ACCOUNTS,
  [ProfitLossNodeType.ACCOUNT]: ProfitLossSheetRowType.ACCOUNT,
  [ProfitLossNodeType.EQUATION]: ProfitLossSheetRowType.TOTAL,
};

export class ProfitLossSheetTable extends flow(
  ProfitLossTablePreviousPeriod,
  ProfitLossTablePreviousYear,
  ProfitLossSheetTablePercentage,
  ProfitLossSheetTableDatePeriods,
  ProfitLossSheetBase,
  FinancialSheetStructure,
  FinancialTable,
)(class {} as GConstructor<FinancialSheet>) {
  readonly query: ProfitLossSheetQuery;
  readonly i18n: I18nService;

  public reportData: IProfitLossSheetNode[];

  /**
   * Constructor method.
   * @param {} date
   * @param {IProfitLossSheetQuery} query
   */
  constructor(data: any, query: IProfitLossSheetQuery, i18n: I18nService) {
    super();

    this.query = new ProfitLossSheetQuery(query);
    this.reportData = data;
    this.i18n = i18n;
  }

  // ----------------------------------
  // # Rows
  // ----------------------------------
  /**
   * Retrieve the total column accessor.
   * @return {ITableColumnAccessor[]}
   */
  private totalColumnAccessor = (): ITableColumnAccessor[] => {
    return flow(
      when(
        this.query.isPreviousPeriodActive,
        (accessors: ITableColumnAccessor[]) => [
          ...this.previousPeriodColumnAccessor(),
          ...accessors,
        ],
      ),
      when(
        this.query.isPreviousYearActive,
        (accessors: ITableColumnAccessor[]) => [
          ...this.previousYearColumnAccessor(),
          ...accessors,
        ],
      ),
      (accessors: ITableColumnAccessor[]) => [
        ...this.percentageColumnsAccessor(),
        ...accessors,
      ],
      (accessors: ITableColumnAccessor[]) => [
        {
          key: PROFIT_LOSS_COLUMN_KEYS.TOTAL,
          accessor: 'total.formattedAmount',
        },
        ...accessors,
      ],
    )([]);
  };

  /**
   * Common columns accessors.
   * @returns {ITableColumnAccessor}
   */
  private commonColumnsAccessors = (): ITableColumnAccessor[] => {
    return flow(
      ifElse(
        this.query.isDatePeriodsColumnsType,
        (accessors: ITableColumnAccessor[]) => [
          ...this.datePeriodsColumnsAccessors(),
          ...accessors,
        ],
        (accessors: ITableColumnAccessor[]) => [
          ...this.totalColumnAccessor(),
          ...accessors,
        ],
      ),
      (accessors: ITableColumnAccessor[]) => [
        { key: PROFIT_LOSS_COLUMN_KEYS.NAME, accessor: 'name' },
        ...accessors,
      ],
    )([]);
  };

  /**
   * Maps the account, section or equation node to its table row.
   */
  private nodeToTableRowCompose = (node: IProfitLossSheetNode): ITableRow =>
    statementNodeRowMapper(
      node,
      this.commonColumnsAccessors(),
      rowTypes[node.nodeType],
    );

  /**
   * Retrieves the table rows.
   * @returns {ITableRow[]}
   */
  public tableRows = (): ITableRow[] =>
    this.mapStatementRows(this.reportData, this.nodeToTableRowCompose);

  // ----------------------------------
  // # Columns.
  // ----------------------------------
  /**
   * Retrieve total column children columns.
   * @returns {ITableColumn[]}
   */
  private tableColumnChildren = (): ITableColumn[] => {
    return flow(
      when(this.query.isPreviousPeriodActive, (columns: ITableColumn[]) => [
        ...this.getPreviousPeriodColumns(),
        ...columns,
      ]),
      when(this.query.isPreviousYearActive, (columns: ITableColumn[]) => [
        ...this.getPreviousYearColumns(),
        ...columns,
      ]),
      (columns: ITableColumn[]) => [...this.percentageColumns(), ...columns],
      unless(isEmpty, (columns: ITableColumn[]) => [
        {
          key: PROFIT_LOSS_COLUMN_KEYS.TOTAL,
          label: this.i18n.t('profit_loss_sheet.total'),
        },
        ...columns,
      ]),
    )([]);
  };

  /**
   * Retrieves the total column.
   * @returns {ITableColumn[]}
   */
  private totalColumn = (): ITableColumn[] => {
    return [
      {
        key: PROFIT_LOSS_COLUMN_KEYS.TOTAL,
        label: this.i18n.t('profit_loss_sheet.total'),
        children: this.tableColumnChildren(),
      },
    ];
  };

  /**
   * Retrieves the table columns.
   * @returns {ITableColumn[]}
   */
  public tableColumns = (): ITableColumn[] => {
    return flow(
      ifElse(
        this.query.isDatePeriodsColumnsType,
        (columns: ITableColumn[]) => [...this.datePeriodsColumns(), ...columns],
        (columns: ITableColumn[]) => [...this.totalColumn(), ...columns],
      ),
      (columns: ITableColumn[]) => [
        {
          key: PROFIT_LOSS_COLUMN_KEYS.NAME,
          label: this.i18n.t('profit_loss_sheet.account_name'),
        },
        ...columns,
      ],
      this.tableColumnsCellIndexing,
    )([]);
  };
}
