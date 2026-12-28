import * as A from 'fp-ts/Array';
import * as O from 'fp-ts/Option';
import * as R from 'fp-ts/Record';
import { flow, pipe } from 'fp-ts/function';
import type { I18nService } from 'nestjs-i18n';
import type { GConstructor } from '@/common/types/Constructor';
import { BudgetType } from '@/modules/EE/Budgets/types/Budgets.types';
import { FinancialEvaluateEquation } from '@/modules/FinancialStatements/common/FinancialEvaluateEquation';
import type { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import { getBalanceSheetSchema } from '@/modules/FinancialStatements/modules/BalanceSheet/BalanceSheetSchema';
import { BALANCE_SHEET_SCHEMA_NODE_TYPE } from '@/modules/FinancialStatements/modules/BalanceSheet/BalanceSheet.types';
import { getProfitLossSheetSchema } from '@/modules/FinancialStatements/modules/ProfitLossSheet/ProfitLossSchema';
import { ProfitLossNodeType } from '@/modules/FinancialStatements/modules/ProfitLossSheet/ProfitLossSheet.types';
import type {
  IBudgetVsActualActualNode,
  IBudgetVsActualAccountRow,
  IBudgetVsActualCell,
  IBudgetVsActualStatementRow,
} from './BudgetVsActual.types';
import type { BudgetVsActualRepository } from './BudgetVsActualRepository';
import { BUDGET_VS_ACTUAL_ROW_TYPE } from './constants';

interface StatementSection {
  id: string;
  name: string;
  type?: string;
  accountsTypes?: string[];
  alwaysShow?: boolean;
  equation?: string;
  children?: StatementSection[];
}

type GetStatementAccounts = (
  accountTypes: readonly string[],
) => IBudgetVsActualStatementRow[];

interface StatementContext {
  periodCount: number;
  getAccountsByTypes: GetStatementAccounts;
}

type StatementAmounts = Pick<IBudgetVsActualCell, 'budget' | 'actual'>;
type ReadStatementAmounts = (
  row: IBudgetVsActualStatementRow,
) => StatementAmounts;

interface ParsedStatementSection {
  schema: StatementSection;
  row: IBudgetVsActualStatementRow;
}

interface ActualStatementContext {
  budgetRows: ReadonlyMap<string, IBudgetVsActualStatementRow>;
  periodCount: number;
}

export const BudgetVsActualStatementRows = <
  T extends GConstructor<FinancialSheet>,
>(
  Base: T,
) =>
  class extends FinancialEvaluateEquation(Base) {
    public repository: BudgetVsActualRepository;
    public i18n: I18nService;

    protected getCell: (budget: number, actual: number) => IBudgetVsActualCell;

    protected getTotalCell: (
      budget: number,
      actual: number,
    ) => IBudgetVsActualCell;
    protected getRolledUpCells: (
      rows: IBudgetVsActualStatementRow[],
      periodCount: number,
    ) => IBudgetVsActualCell[];

    protected getRolledUpTotal: (
      rows: IBudgetVsActualStatementRow[],
    ) => IBudgetVsActualCell;

    protected getStatementAccountsByTypes: (
      accountRows: IBudgetVsActualAccountRow[],
      periodCount: number,
    ) => GetStatementAccounts;

    /**
     * Builds the statement hierarchy when the selected budget has a type.
     */
    public getStatementRows = (
      accountRows: IBudgetVsActualAccountRow[],
      periodCount: number,
      actualRows?: IBudgetVsActualActualNode[],
    ): IBudgetVsActualStatementRow[] | undefined => {
      const budgetType = this.repository.budget?.budgetType;
      if (!budgetType) {
        return undefined;
      }
      const budgetRows = this.statementSchemaParser({
        periodCount,
        getAccountsByTypes: this.getStatementAccountsByTypes(
          accountRows,
          periodCount,
        ),
      })(this.getStatementSchema(budgetType));

      return actualRows?.length
        ? this.getStatementWithActuals(actualRows, budgetRows, periodCount)
        : budgetRows;
    };

    /**
     * Keeps statement totals and the ancestors of matching accounts.
     */
    public filterStatementRows = (matchingIds: ReadonlySet<number>) => {
      const filterRows = A.filterMap<
        IBudgetVsActualStatementRow,
        IBudgetVsActualStatementRow
      >(({ children, ...row }) => {
        const visibleChildren = filterRows(children ?? []);

        if (
          row.nodeType === BUDGET_VS_ACTUAL_ROW_TYPE.ACCOUNT &&
          !matchingIds.has(row.accountId) &&
          !visibleChildren.length
        ) {
          return O.none;
        }
        return O.some({
          ...row,
          ...(visibleChildren.length && { children: visibleChildren }),
        });
      });
      return filterRows;
    };

    /**
     * Adds budget values to the source statement's rows and keeps its order.
     */
    private getStatementWithActuals = (
      actualRows: IBudgetVsActualActualNode[],
      budgetRows: IBudgetVsActualStatementRow[],
      periodCount: number,
    ): IBudgetVsActualStatementRow[] => {
      const budgetsById = this.reduceNodesDeep(
        budgetRows,
        (
          rows: Map<string, IBudgetVsActualStatementRow>,
          row: IBudgetVsActualStatementRow,
        ) => rows.set(row.id, row),
        new Map<string, IBudgetVsActualStatementRow>(),
      );

      return A.map(
        this.actualStatementRowMapper({ budgetRows: budgetsById, periodCount }),
      )(actualRows);
    };

    /**
     * Maps actual amounts and budget values into a comparison row.
     */
    private actualStatementRowMapper =
      (context: ActualStatementContext) =>
      (actual: IBudgetVsActualActualNode): IBudgetVsActualStatementRow => {
        const accountId = typeof actual.id === 'number' ? actual.id : undefined;
        const id =
          accountId === undefined ? String(actual.id) : `account:${accountId}`;
        const budget = context.budgetRows.get(id);
        const nodeType = this.getActualRowType(actual);
        const children = A.map(this.actualStatementRowMapper(context))(
          actual.children ?? [],
        );

        return {
          id,
          name: actual.name,
          nodeType,
          ...(accountId === undefined ? {} : { accountId }),
          cells: A.makeBy(
            context.periodCount,
            this.actualPeriodCellMapper(actual, budget),
          ),
          total: this.getTotalCell(
            budget?.total.budget ?? 0,
            actual.total.amount,
          ),
          ...(children.length ? { children } : {}),
        };
      };

    /**
     * Uses the source report's numeric amount for the matching period.
     */
    private actualPeriodCellMapper =
      (
        actual: IBudgetVsActualActualNode,
        budget?: IBudgetVsActualStatementRow,
      ) =>
      (index: number): IBudgetVsActualCell =>
        this.getCell(
          budget?.cells[index]?.budget ?? 0,
          actual.horizontalTotals?.[index]?.total.amount ?? 0,
        );

    /**
     * Identifies account, section, and calculated rows in either source report.
     */
    private getActualRowType = ({
      nodeType,
    }: IBudgetVsActualActualNode): BUDGET_VS_ACTUAL_ROW_TYPE => {
      if (nodeType === ProfitLossNodeType.ACCOUNT)
        return BUDGET_VS_ACTUAL_ROW_TYPE.ACCOUNT;
      return nodeType === ProfitLossNodeType.EQUATION ||
        nodeType === BALANCE_SHEET_SCHEMA_NODE_TYPE.NET_INCOME
        ? BUDGET_VS_ACTUAL_ROW_TYPE.TOTAL
        : BUDGET_VS_ACTUAL_ROW_TYPE.SECTION;
    };

    /**
     * Selects the Balance Sheet or Profit & Loss schema for the budget.
     */
    private getStatementSchema = (
      budgetType: BudgetType,
    ): StatementSection[] =>
      budgetType === BudgetType.BalanceSheet
        ? getBalanceSheetSchema()
        : getProfitLossSheetSchema();

    /**
     * Shows calculated rows, sections with children, and sections marked to always show.
     */
    private isVisibleSection = ({
      schema,
      row,
    }: ParsedStatementSection): boolean =>
      Boolean(
        schema.alwaysShow ||
          row.nodeType === BUDGET_VS_ACTUAL_ROW_TYPE.TOTAL ||
          row.children?.length,
      );

    /**
     * Resolves sections in schema order before filtering them for display.
     */
    private statementSchemaParser = (
      context: StatementContext,
    ): ((schema: StatementSection[]) => IBudgetVsActualStatementRow[]) =>
      flow(
        A.filter(
          (section: StatementSection) =>
            section.type !== BALANCE_SHEET_SCHEMA_NODE_TYPE.NET_INCOME,
        ),
        // Empty sections still supply zero amounts to later equations.
        A.reduce<StatementSection, ParsedStatementSection[]>(
          [],
          this.parseStatementSection(context),
        ),
        A.filter(this.isVisibleSection),
        A.map(({ row }) => row),
      );

    /**
     * Resolves one section using the rows already built for earlier sections.
     */
    private parseStatementSection =
      (context: StatementContext) =>
      (
        sections: ParsedStatementSection[],
        schema: StatementSection,
      ): ParsedStatementSection[] => {
        const row = schema.equation
          ? this.equationSectionMapper(schema, sections, context.periodCount)
          : this.accountSectionMapper(schema, context);
        return A.append({ schema, row })(sections);
      };

    /**
     * Builds a section and totals its account rows and nested sections.
     */
    private accountSectionMapper = (
      schema: StatementSection,
      context: StatementContext,
    ): IBudgetVsActualStatementRow => {
      const accounts = context.getAccountsByTypes(schema.accountsTypes ?? []);
      const sections = this.statementSchemaParser(context)(
        schema.children ?? [],
      );
      const children = [...accounts, ...sections];

      return {
        id: schema.id,
        name: this.i18n.t(schema.name),
        nodeType: BUDGET_VS_ACTUAL_ROW_TYPE.SECTION,
        cells: this.getRolledUpCells(children, context.periodCount),
        total: this.getRolledUpTotal(children),
        ...(children.length && { children }),
      };
    };

    /**
     * Builds a calculated statement row by evaluating its formula for each period.
     */
    private equationSectionMapper = (
      schema: StatementSection,
      sections: ParsedStatementSection[],
      periodCount: number,
    ): IBudgetVsActualStatementRow => {
      const evaluate = this.equationAmounts(schema.equation, sections);
      const total = evaluate((row) => row.total);

      return {
        id: schema.id,
        name: this.i18n.t(schema.name),
        nodeType: BUDGET_VS_ACTUAL_ROW_TYPE.TOTAL,
        cells: A.makeBy(periodCount, (index) => {
          const { budget, actual } = evaluate((row) => row.cells[index]);
          return this.getCell(budget, actual);
        }),
        total: this.getTotalCell(total.budget, total.actual),
      };
    };

    /**
     * Evaluates the same formula separately for Budget and Actual.
     */
    private equationAmounts =
      (equation: string, sections: ParsedStatementSection[]) =>
      (readAmounts: ReadStatementAmounts): StatementAmounts => ({
        budget: this.evaluateEquation(
          equation,
          this.getEquationScope(sections, readAmounts, 'budget'),
        ),
        actual: this.evaluateEquation(
          equation,
          this.getEquationScope(sections, readAmounts, 'actual'),
        ),
      });

    /**
     * Indexes earlier section amounts by ID for one period and amount field.
     */
    private getEquationScope = (
      sections: ParsedStatementSection[],
      readAmounts: ReadStatementAmounts,
      field: 'budget' | 'actual',
    ): Record<string, number> =>
      pipe(
        sections,
        A.map(({ row }): [string, number] => [row.id, readAmounts(row)[field]]),
        R.fromEntries,
      );
  };
