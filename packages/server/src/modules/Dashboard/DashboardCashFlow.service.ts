import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { bignumber } from 'mathjs';
import * as moment from 'moment';
import { raw } from 'objection';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { Account } from '../Accounts/models/Account.model';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import type { TenantModelProxy } from '../System/models/TenantBaseModel';
import { IsolationLevel } from '../Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { TransformerInjectable } from '../Transformer/TransformerInjectable.service';
import { DashboardCacheService } from './DashboardCache.service';
import {
  DashboardCashFlowTransformer,
  type CashFlowTotals,
} from './DashboardCashFlow.transformer';
import type { DashboardCashFlowResponseDto } from './dtos/DashboardCashFlowResponse.dto';
import type { DashboardDateRangeQueryDto } from './dtos/DashboardDateRangeQuery.dto';

interface CashMovementTotalsRow {
  date: string;
  cashIn: string | number;
  cashOut: string | number;
}

@Injectable()
export class DashboardCashFlowService {
  constructor(
    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,
    @Inject(AccountTransaction.name)
    private readonly transactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,
    private readonly transformer: TransformerInjectable,
    private readonly unitOfWork: UnitOfWork,
    private readonly cache: DashboardCacheService,
  ) {}

  async getCashFlow(
    query: DashboardDateRangeQueryDto,
  ): Promise<DashboardCashFlowResponseDto> {
    const { fromDate, toDate } = query;
    if (fromDate > toDate) {
      throw new BadRequestException(
        'Start date must be on or before end date.',
      );
    }

    const totals = await this.cache.remember(
      `cash-flow:${fromDate}:${toDate}`,
      () => this.calculateCashFlow(query),
    );

    return this.transformer.transform(
      totals,
      new DashboardCashFlowTransformer(),
    );
  }

  private async calculateCashFlow(
    query: DashboardDateRangeQueryDto,
  ): Promise<CashFlowTotals> {
    const { fromDate, toDate } = query;
    const start = moment.utc(fromDate);
    const end = moment.utc(toDate);
    const periodFormat = end.diff(start, 'days') < 31 ? '%Y-%m-%d' : '%Y-%m';
    const { openingBalance, movements } = await this.getLedgerTotals(
      query,
      periodFormat,
    );

    const opening = bignumber(openingBalance);
    let cashIn = bignumber(0);
    let cashOut = bignumber(0);
    const history = movements.map((movement) => {
      cashIn = cashIn.plus(movement.cashIn);
      cashOut = cashOut.plus(movement.cashOut);
      return {
        date: movement.date,
        balance: opening.plus(cashIn).minus(cashOut).toNumber(),
      };
    });
    const netChange = cashIn.minus(cashOut);
    if (history.at(-1)?.date !== toDate) {
      history.push({
        date: toDate,
        balance: opening.plus(netChange).toNumber(),
      });
    }

    return {
      fromDate,
      toDate,
      openingBalance: opening.toNumber(),
      cashIn: cashIn.toNumber(),
      cashOut: cashOut.toNumber(),
      netChange: netChange.toNumber(),
      history,
    };
  }

  private getLedgerTotals(
    { fromDate, toDate }: DashboardDateRangeQueryDto,
    periodFormat: string,
  ) {
    return this.unitOfWork.withTransaction(
      async (trx) => {
        const cashAccounts = this.accountModel()
          .query(trx)
          .whereIn('accountType', [ACCOUNT_TYPE.CASH, ACCOUNT_TYPE.BANK])
          .select('id');
        const ledger = this.transactionModel()
          .query(trx)
          .whereIn('accountId', cashAccounts)
          .modify('filterByBasis', AccountingBasis.Accrual);
        const cashChange = raw(
          'COALESCE(??, 0) - COALESCE(??, 0)',
          'debit',
          'credit',
        );

        const opening = await ledger
          .clone()
          .where('date', '<', fromDate)
          .select(raw('COALESCE(SUM(?), 0)', cashChange).as('openingBalance'))
          .toKnexQuery<{ openingBalance: string | number }>()
          .first();

        // Net cash postings per transaction so transfers between cash accounts cancel out.
        const cashPostings = ledger
          .modify('filterDateRange', fromDate, toDate)
          .select('date', raw('SUM(?)', cashChange).as('netAmount'))
          .groupBy('date', 'referenceType', 'referenceId')
          .groupByRaw('CASE WHEN ?? IS NULL OR ?? IS NULL THEN ?? END', [
            'referenceType',
            'referenceId',
            'id',
          ])
          .toKnexQuery()
          .as('cashPostings');

        const movements = await trx(cashPostings)
          .select<CashMovementTotalsRow[]>(
            trx.raw('DATE_FORMAT(MAX(??), ?) AS ??', [
              'date',
              '%Y-%m-%d',
              'date',
            ]),
            trx.raw('SUM(GREATEST(??, 0)) AS ??', ['netAmount', 'cashIn']),
            trx.raw('SUM(GREATEST(-??, 0)) AS ??', ['netAmount', 'cashOut']),
          )
          .groupByRaw('DATE_FORMAT(??, ?)', ['date', periodFormat])
          .orderBy('date');

        return { openingBalance: opening?.openingBalance ?? 0, movements };
      },
      undefined,
      IsolationLevel.REPEATABLE_READ,
    );
  }
}
