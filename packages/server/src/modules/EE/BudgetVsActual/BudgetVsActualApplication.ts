import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { budgetEvents } from '@/modules/EE/Budgets/Budgets.events';
import { BudgetVsActualExportInjectable } from './BudgetVsActualExportInjectable';
import { BudgetVsActualPdfInjectable } from './BudgetVsActualPdfInjectable';
import { BudgetVsActualService } from './BudgetVsActualService';
import { BudgetVsActualTableInjectable } from './BudgetVsActualTableInjectable';
import {
  IBudgetVsActualQuery,
  IBudgetVsActualResponse,
  IBudgetVsActualTable,
} from './BudgetVsActual.types';

@Injectable()
export class BudgetVsActualApplication {
  /** Dispatch report requests and distinguish interactive views from file exports. */
  constructor(
    private readonly budgetVsActualService: BudgetVsActualService,
    private readonly budgetVsActualTable: BudgetVsActualTableInjectable,
    private readonly budgetVsActualExport: BudgetVsActualExportInjectable,
    private readonly budgetVsActualPdf: BudgetVsActualPdfInjectable,
    private readonly eventPublisher: EventEmitter2,
  ) {}

  /** Notify subscribers only after the requested interactive report has rendered. */
  private async reportViewed(query: IBudgetVsActualQuery) {
    // Triggers `onBudgetVsActualViewed` event.
    await this.eventPublisher.emitAsync(budgetEvents.onBudgetVsActualViewed, {
      query,
    });
  }

  /**
   * Retrieves the budget vs actual report.
   * @param {IBudgetVsActualQuery} query - The report query.
   * @returns {Promise<IBudgetVsActualResponse>}
   */
  public async sheet(
    query: IBudgetVsActualQuery,
  ): Promise<IBudgetVsActualResponse> {
    const report = await this.budgetVsActualService.budgetVsActual(query);
    await this.reportViewed(query);
    return { data: report.data, query: report.query, meta: report.meta };
  }

  /**
   * Retrieves the budget vs actual report in table format.
   * @param {IBudgetVsActualQuery} query - The report query.
   * @returns {Promise<IBudgetVsActualTable>}
   */
  public async table(
    query: IBudgetVsActualQuery,
  ): Promise<IBudgetVsActualTable> {
    const table = await this.budgetVsActualTable.table(query);
    await this.reportViewed(query);
    return table;
  }

  /**
   * Retrieves the budget vs actual report in csv format.
   * @param {IBudgetVsActualQuery} query - The report query.
   * @returns {Promise<string>}
   */
  public csv(query: IBudgetVsActualQuery): Promise<string> {
    return this.budgetVsActualExport.csv(query);
  }

  /**
   * Retrieves the budget vs actual report in xlsx format.
   * @param {IBudgetVsActualQuery} query - The report query.
   * @returns {Promise<Buffer>}
   */
  public xlsx(query: IBudgetVsActualQuery): Promise<Buffer> {
    return this.budgetVsActualExport.xlsx(query);
  }

  /**
   * Retrieves the budget vs actual report in pdf format.
   * @param {IBudgetVsActualQuery} query - The report query.
   * @returns {Promise<Buffer>}
   */
  public pdf(query: IBudgetVsActualQuery): Promise<Buffer> {
    return this.budgetVsActualPdf.pdf(query);
  }
}
