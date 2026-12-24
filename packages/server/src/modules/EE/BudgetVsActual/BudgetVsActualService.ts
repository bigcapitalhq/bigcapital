import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { I18nService } from 'nestjs-i18n';
import { budgetEvents } from '@/modules/EE/Budgets/Budgets.events';
import type { BudgetType } from '@/modules/EE/Budgets/types/Budgets.types';
import { AccountingBasisService } from '@/modules/FinancialStatements/common/AccountingBasisService';
import { BudgetVsActual } from './BudgetVsActual';
import { BudgetVsActualActualStatement } from './BudgetVsActualActualStatement';
import { BudgetVsActualMeta } from './BudgetVsActualMeta';
import { BudgetVsActualRepository } from './BudgetVsActualRepository';
import { mergeQueryWithDefaults } from './utils';
import {
  IBudgetVsActualQuery,
  IBudgetVsActualResponse,
} from './BudgetVsActual.types';

@Injectable()
export class BudgetVsActualService {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly budgetVsActualMeta: BudgetVsActualMeta,
    private readonly actualStatement: BudgetVsActualActualStatement,
    private readonly eventPublisher: EventEmitter2,
    private readonly i18n: I18nService,
    private readonly accountingBasisService: AccountingBasisService,
  ) {}

  /**
   * Retrieves the budget vs actual report.
   * @param {IBudgetVsActualQuery} query - The report query.
   */
  public budgetVsActual = async (
    query: IBudgetVsActualQuery,
  ): Promise<IBudgetVsActualResponse & { budgetType: BudgetType | null }> => {
    const filter = await this.accountingBasisService.resolveQuery(
      mergeQueryWithDefaults(query),
    );

    // Keep the selected budget and query together for each report run.
    const repository = await this.moduleRef.resolve(BudgetVsActualRepository);
    repository.setFilter(filter);
    await repository.asyncInitialize();

    // The normalized query after applying the budget defaults.
    const normalizedQuery = repository.query;

    // Retrieve the report meta.
    const meta = await this.budgetVsActualMeta.meta(
      repository.budget,
      normalizedQuery,
    );
    // Report instance.
    const reportInstance = new BudgetVsActual(
      repository,
      normalizedQuery,
      this.i18n,
      { baseCurrency: meta.baseCurrency, dateFormat: meta.dateFormat },
    );
    // Report data.
    const { budgetType } = repository.budget;
    const actualStatement = budgetType
      ? await this.actualStatement.getStatement(
          budgetType,
          normalizedQuery,
          meta,
        )
      : undefined;
    const data = reportInstance.reportData(actualStatement);

    // Triggers `onBudgetVsActualViewed` event.
    await this.eventPublisher.emitAsync(budgetEvents.onBudgetVsActualViewed, {
      query,
    });

    return {
      data,
      query: normalizedQuery,
      meta,
      budgetType,
    };
  };
}
