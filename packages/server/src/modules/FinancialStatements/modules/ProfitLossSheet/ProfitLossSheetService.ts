import {
  IProfitLossSheetQuery,
  IProfitLossSheetMeta,
  IProfitLossSheetNode,
} from './ProfitLossSheet.types';
import ProfitLossSheet from './ProfitLossSheet';
import { mergeQueryWithDefaults } from './utils';
import { ProfitLossSheetRepository } from './ProfitLossSheetRepository';
import { ProfitLossSheetMeta } from './ProfitLossSheetMeta';
import { events } from '@/common/events/events';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Injectable, Scope } from '@nestjs/common';
import { pipe } from 'fp-ts/function';
import { I18nService } from 'nestjs-i18n';
import {
  AccountingBasisService,
  WithAccountingBasis,
} from '../../common/AccountingBasisService';
import { normalizeComparisonQuery } from '../../common/normalizeComparisonQuery';
import { IFinancialReportMeta } from '../../types/Report.types';

@Injectable({ scope: Scope.REQUEST })
export class ProfitLossSheetService {
  constructor(
    private readonly profitLossSheetMeta: ProfitLossSheetMeta,
    private readonly eventPublisher: EventEmitter2,
    private readonly i18nService: I18nService,
    private readonly profitLossRepository: ProfitLossSheetRepository,
    private readonly accountingBasisService: AccountingBasisService,
  ) {}

  /**
   * Applies the statement defaults and resolves the accounting basis.
   */
  public resolveQuery = (query: Partial<IProfitLossSheetQuery>) =>
    pipe(query, mergeQueryWithDefaults, normalizeComparisonQuery, (filter) =>
      this.accountingBasisService.resolveQuery(filter),
    );

  /**
   * Builds Profit & Loss rows alongside the ledger used to calculate them.
   */
  public buildStatement = async (
    query: WithAccountingBasis<IProfitLossSheetQuery>,
    meta: IFinancialReportMeta,
  ) => {
    await this.profitLossRepository.asyncInitialize(query);
    const rows = new ProfitLossSheet(
      this.profitLossRepository,
      query,
      this.i18nService,
      meta,
    ).reportData();
    return { rows, ledger: this.profitLossRepository.totalAccountsLedger };
  };

  /**
   * Retrieve profit/loss sheet statement.
   * @param {IProfitLossSheetQuery} query
   * @return { }
   */
  public profitLossSheet = async (
    query: IProfitLossSheetQuery,
  ): Promise<{
    data: IProfitLossSheetNode[];
    query: IProfitLossSheetQuery;
    meta: IProfitLossSheetMeta;
  }> => {
    const filter = await this.resolveQuery(query);
    const meta = await this.profitLossSheetMeta.meta(filter);
    const { rows: data } = await this.buildStatement(filter, meta);

    // Triggers `onProfitLossSheetViewed` event.
    await this.eventPublisher.emitAsync(
      events.reports.onProfitLossSheetViewed,
      { query },
    );

    return {
      query: filter,
      data,
      meta,
    };
  };
}
