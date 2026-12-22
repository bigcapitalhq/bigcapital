import { I18nService } from 'nestjs-i18n';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import { BudgetVsActualQuery } from './BudgetVsActualQuery';
import { IBudgetVsActualReportData } from './BudgetVsActual.types';

/**
 * Budget vs actual table base.
 *
 * Holds the table data and the report query shared by the table mixins.
 */
export const BudgetVsActualTableBase = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class BudgetVsActualTableBase extends Base {
    /**
     * The report data.
     */
    public data: IBudgetVsActualReportData;

    /**
     * The report query.
     */
    public query: BudgetVsActualQuery;

    /**
     * The localization service.
     */
    public i18n: I18nService;
  };
