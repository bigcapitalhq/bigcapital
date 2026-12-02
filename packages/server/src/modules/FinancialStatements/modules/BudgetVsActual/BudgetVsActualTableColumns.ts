import { flow } from 'fp-ts/function';
import * as A from 'fp-ts/Array';
import { I18nService } from 'nestjs-i18n';
import { when } from '@/common/fp';
import { GConstructor } from '@/common/types/Constructor';
import { BudgetType } from '@/modules/Budgets/types/Budgets.types';
import { FinancialSheet } from '../../common/FinancialSheet';
import { BUDGET_VS_ACTUAL_COLUMN_KEYS } from '../../common/constants/tableColumnKeys';
import { BudgetVsActualQuery } from './BudgetVsActualQuery';
import {
  IBudgetVsActualAccountRow,
  IBudgetVsActualPeriod,
  IBudgetVsActualReportData,
  IBudgetVsActualTotals,
} from './BudgetVsActual.types';

/**
 * The table leaf column descriptor.
 *
 * The same descriptor is used by the columns builder and the rows accessors
 * builder, so the table columns and the row cells always stay aligned.
 */
export interface IBudgetVsActualTableColumnLeaf {
  key: string;
  label: string;
  accountAccessor: (row: IBudgetVsActualAccountRow) => string;
  totalAccessor: (totals: IBudgetVsActualTotals) => string;
}

/**
 * The table column group descriptor.
 */
export interface IBudgetVsActualTableColumnGroup {
  key: string;
  label: string;
  leaves: IBudgetVsActualTableColumnLeaf[];
}

/**
 * Budget vs actual table columns.
 *
 * Builds the grouped columns tree groups tree (a group per period, plus the
 * report total group) and the leaf columns of each group. The difference
 * columns are appended conditionally based on the report query.
 */
export const BudgetVsActualTableColumns = <
  T extends GConstructor<FinancialSheet>,
>(
  Base: T,
) =>
  class extends Base {
    public data: IBudgetVsActualReportData;
    public budgetType?: BudgetType | null;
    public query: BudgetVsActualQuery;
    public i18n: I18nService;

    /**
     * Retrieves the account column leaf.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    public getAccountColumnLeaf = (): IBudgetVsActualTableColumnLeaf => {
      return {
        key: BUDGET_VS_ACTUAL_COLUMN_KEYS.ACCOUNT,
        label: this.i18n.t('budget_vs_actual.account_name'),
        accountAccessor: (row: IBudgetVsActualAccountRow) => row.accountName,
        totalAccessor: () => this.i18n.t('budget_vs_actual.total'),
      };
    };

    /**
     * Retrieves the period budget leaf column.
     * @param {IBudgetVsActualPeriod} period - The report period.
     * @param {number} index - The period index.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    private getPeriodBudgetLeaf = (
      period: IBudgetVsActualPeriod,
      index: number,
    ): IBudgetVsActualTableColumnLeaf => {
      return {
        key: `${BUDGET_VS_ACTUAL_COLUMN_KEYS.BUDGET}_${period.key}`,
        label: this.i18n.t('budget_vs_actual.budget'),
        accountAccessor: (row: IBudgetVsActualAccountRow) =>
          row.cells[index]?.formattedBudget ?? '',
        totalAccessor: (totals: IBudgetVsActualTotals) =>
          totals.periods[index]?.formattedBudget ?? '',
      };
    };

    /**
     * Retrieves the period actual leaf column.
     * @param {IBudgetVsActualPeriod} period - The report period.
     * @param {number} index - The period index.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    private getPeriodActualLeaf = (
      period: IBudgetVsActualPeriod,
      index: number,
    ): IBudgetVsActualTableColumnLeaf => {
      return {
        key: `${BUDGET_VS_ACTUAL_COLUMN_KEYS.ACTUAL}_${period.key}`,
        label: this.i18n.t('budget_vs_actual.actual'),
        accountAccessor: (row: IBudgetVsActualAccountRow) =>
          row.cells[index]?.formattedActual ?? '',
        totalAccessor: (totals: IBudgetVsActualTotals) =>
          totals.periods[index]?.formattedActual ?? '',
      };
    };

    /**
     * Retrieves the period difference leaf column.
     * @param {IBudgetVsActualPeriod} period - The report period.
     * @param {number} index - The period index.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    private getPeriodDifferenceLeaf = (
      period: IBudgetVsActualPeriod,
      index: number,
    ): IBudgetVsActualTableColumnLeaf => {
      return {
        key: `${BUDGET_VS_ACTUAL_COLUMN_KEYS.DIFFERENCE}_${period.key}`,
        label: this.i18n.t('budget_vs_actual.difference'),
        accountAccessor: (row: IBudgetVsActualAccountRow) =>
          row.cells[index]?.formattedDifference ?? '',
        totalAccessor: (totals: IBudgetVsActualTotals) =>
          totals.periods[index]?.formattedDifference ?? '',
      };
    };

    /**
     * Retrieves the period difference percentage leaf column.
     * @param {IBudgetVsActualPeriod} period - The report period.
     * @param {number} index - The period index.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    private getPeriodDifferencePercentageLeaf = (
      period: IBudgetVsActualPeriod,
      index: number,
    ): IBudgetVsActualTableColumnLeaf => {
      return {
        key: `${BUDGET_VS_ACTUAL_COLUMN_KEYS.DIFFERENCE_PERCENTAGE}_${period.key}`,
        label: this.i18n.t('budget_vs_actual.difference_percentage'),
        accountAccessor: (row: IBudgetVsActualAccountRow) =>
          row.cells[index]?.formattedDifferencePercentage ?? '',
        totalAccessor: (totals: IBudgetVsActualTotals) =>
          totals.periods[index]?.formattedDifferencePercentage ?? '',
      };
    };

    /**
     * Retrieves the total budget leaf column.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    private getTotalBudgetLeaf = (): IBudgetVsActualTableColumnLeaf => {
      return {
        key: BUDGET_VS_ACTUAL_COLUMN_KEYS.TOTAL_BUDGET,
        label: this.i18n.t('budget_vs_actual.budget'),
        accountAccessor: (row: IBudgetVsActualAccountRow) =>
          row.total.formattedBudget,
        totalAccessor: (totals: IBudgetVsActualTotals) =>
          totals.total.formattedBudget,
      };
    };

    /**
     * Retrieves the total actual leaf column.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    private getTotalActualLeaf = (): IBudgetVsActualTableColumnLeaf => {
      return {
        key: BUDGET_VS_ACTUAL_COLUMN_KEYS.TOTAL_ACTUAL,
        label: this.i18n.t('budget_vs_actual.actual'),
        accountAccessor: (row: IBudgetVsActualAccountRow) =>
          row.total.formattedActual,
        totalAccessor: (totals: IBudgetVsActualTotals) =>
          totals.total.formattedActual,
      };
    };

    /**
     * Retrieves the total difference leaf column.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    private getTotalDifferenceLeaf = (): IBudgetVsActualTableColumnLeaf => {
      return {
        key: BUDGET_VS_ACTUAL_COLUMN_KEYS.TOTAL_DIFFERENCE,
        label: this.i18n.t('budget_vs_actual.difference'),
        accountAccessor: (row: IBudgetVsActualAccountRow) =>
          row.total.formattedDifference,
        totalAccessor: (totals: IBudgetVsActualTotals) =>
          totals.total.formattedDifference,
      };
    };

    /**
     * Retrieves the total difference percentage leaf column.
     * @returns {IBudgetVsActualTableColumnLeaf}
     */
    private getTotalDifferencePercentageLeaf =
      (): IBudgetVsActualTableColumnLeaf => {
        return {
          key: BUDGET_VS_ACTUAL_COLUMN_KEYS.TOTAL_DIFFERENCE_PERCENTAGE,
          label: this.i18n.t('budget_vs_actual.difference_percentage'),
          accountAccessor: (row: IBudgetVsActualAccountRow) =>
            row.total.formattedDifferencePercentage,
          totalAccessor: (totals: IBudgetVsActualTotals) =>
            totals.total.formattedDifferencePercentage,
        };
      };

    /**
     * Appends the difference columns to the given leaves based on the query.
     * @param {IBudgetVsActualTableColumnLeaf[]} leaves - The base leaves.
     * @param {() => IBudgetVsActualTableColumnLeaf} differenceLeaf - The difference leaf.
     * @param {() => IBudgetVsActualTableColumnLeaf} differencePercentageLeaf - The difference percentage leaf.
     * @returns {IBudgetVsActualTableColumnLeaf[]}
     */
    private appendDifferenceLeaves = (
      leaves: IBudgetVsActualTableColumnLeaf[],
      differenceLeaf: () => IBudgetVsActualTableColumnLeaf,
      differencePercentageLeaf: () => IBudgetVsActualTableColumnLeaf,
    ): IBudgetVsActualTableColumnLeaf[] => {
      return flow(
        when(
          this.query.isDifferenceActive,
          (columns: IBudgetVsActualTableColumnLeaf[]) => [
            ...columns,
            differenceLeaf(),
          ],
        ),
        when(
          this.query.isDifferencePercentageActive,
          (columns: IBudgetVsActualTableColumnLeaf[]) => [
            ...columns,
            differencePercentageLeaf(),
          ],
        ),
      )(leaves);
    };

    /**
     * Retrieves the period column group.
     * @param {IBudgetVsActualPeriod} period - The report period.
     * @param {number} index - The period index.
     * @returns {IBudgetVsActualTableColumnGroup}
     */
    public getPeriodColumnGroup = (
      period: IBudgetVsActualPeriod,
      index: number,
    ): IBudgetVsActualTableColumnGroup => {
      return {
        key: `period-${period.key}`,
        label: period.label,
        leaves: this.appendDifferenceLeaves(
          [
            this.getPeriodBudgetLeaf(period, index),
            this.getPeriodActualLeaf(period, index),
          ],
          () => this.getPeriodDifferenceLeaf(period, index),
          () => this.getPeriodDifferencePercentageLeaf(period, index),
        ),
      };
    };

    /**
     * Retrieves the total column group.
     * @returns {IBudgetVsActualTableColumnGroup}
     */
    public getTotalColumnGroup = (): IBudgetVsActualTableColumnGroup => {
      return {
        key: BUDGET_VS_ACTUAL_COLUMN_KEYS.TOTAL,
        label: this.i18n.t('budget_vs_actual.total'),
        leaves: this.appendDifferenceLeaves(
          [this.getTotalBudgetLeaf(), this.getTotalActualLeaf()],
          this.getTotalDifferenceLeaf,
          this.getTotalDifferencePercentageLeaf,
        ),
      };
    };

    /**
     * Retrieves the table column groups.
     * @returns {IBudgetVsActualTableColumnGroup[]}
     */
    public getTableColumnGroups = (): IBudgetVsActualTableColumnGroup[] => {
      const periodGroups = A.mapWithIndex(
        (index: number, period: IBudgetVsActualPeriod) =>
          this.getPeriodColumnGroup(period, index),
      )(this.data.periods);

      return this.budgetType === BudgetType.BalanceSheet
        ? periodGroups
        : [...periodGroups, this.getTotalColumnGroup()];
    };
  };
