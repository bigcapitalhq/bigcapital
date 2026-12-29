import { I18nService } from 'nestjs-i18n';
import { GConstructor } from '@/common/types/Constructor';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import { BudgetVsActualQuery } from './BudgetVsActualQuery';
import type { BudgetVsActualRepository } from './BudgetVsActualRepository';

/**
 * Budget vs actual report base.
 *
 * Holds the report dependencies shared by the report mixins.
 */
export const BudgetVsActualBase = <T extends GConstructor<FinancialSheet>>(
  Base: T,
) =>
  class BudgetVsActualBase extends Base {
    /**
     * The report query.
     */
    public query: BudgetVsActualQuery;

    /**
     * The report repository.
     */
    public repository: BudgetVsActualRepository;

    /**
     * The localization service.
     */
    public i18n: I18nService;
  };
