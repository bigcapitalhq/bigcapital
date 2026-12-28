import { IBalanceSheetDOO, IBalanceSheetQuery } from './BalanceSheet.types';
import { BalanceSheetRepository } from './BalanceSheetRepository';
import { BalanceSheetMetaInjectable } from './BalanceSheetMeta';
import { Injectable, Scope } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { BalanceSheet } from './BalanceSheet';
import { getBalanceSheetDefaultQuery } from './constants';
import { I18nService } from 'nestjs-i18n';
import {
  AccountingBasisService,
  WithAccountingBasis,
} from '../../common/AccountingBasisService';
import { normalizeComparisonQuery } from '../../common/normalizeComparisonQuery';
import { IFinancialReportMeta } from '../../types/Report.types';

@Injectable({ scope: Scope.REQUEST })
export class BalanceSheetInjectable {
  constructor(
    private readonly balanceSheetMeta: BalanceSheetMetaInjectable,
    private readonly eventPublisher: EventEmitter2,
    private readonly i18n: I18nService,
    private readonly balanceSheetRepository: BalanceSheetRepository,
    private readonly accountingBasisService: AccountingBasisService,
  ) {}

  /**
   * Applies the statement defaults and resolves the accounting basis.
   */
  public resolveQuery = (query: Partial<IBalanceSheetQuery>) =>
    this.accountingBasisService.resolveQuery(
      normalizeComparisonQuery({ ...getBalanceSheetDefaultQuery(), ...query }),
    );

  /**
   * Builds Balance Sheet rows alongside the ledger used to calculate them.
   */
  public buildStatement = async (
    query: WithAccountingBasis<IBalanceSheetQuery>,
    meta: IFinancialReportMeta,
  ) => {
    await this.balanceSheetRepository.asyncInitialize(query);
    const rows = new BalanceSheet(
      query,
      this.balanceSheetRepository,
      this.i18n,
      meta,
    ).reportData();
    return { rows, ledger: this.balanceSheetRepository.totalAccountsLedger };
  };

  /**
   * Retrieve balance sheet statement.
   * @param {IBalanceSheetQuery} query - Balance sheet query.
   * @return {Promise<IBalanceSheetStatement>}
   */
  public async balanceSheet(
    query: IBalanceSheetQuery,
  ): Promise<IBalanceSheetDOO> {
    const filter = await this.resolveQuery(query);
    const meta = await this.balanceSheetMeta.meta(filter);
    const { rows: data } = await this.buildStatement(filter, meta);

    // Triggers `onBalanceSheetViewed` event.
    await this.eventPublisher.emitAsync(events.reports.onBalanceSheetViewed, {
      query,
    });
    return {
      query: filter,
      data,
      meta,
    };
  }
}
