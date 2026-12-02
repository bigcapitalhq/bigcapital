import { Inject, Injectable } from '@nestjs/common';
import { raw } from 'objection';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import { ACCOUNT_TYPES } from '@/constants/accounts';
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { BUDGET_ACCOUNT_ROOT_TYPES, BudgetType } from '../types/Budgets.types';

const BALANCE_SHEET_ACCOUNT_TYPES = ACCOUNT_TYPES.filter(({ rootType }) =>
  BUDGET_ACCOUNT_ROOT_TYPES[BudgetType.BalanceSheet].includes(rootType),
).map(({ key }) => key);

interface MonthlyActualsQuery {
  readonly fromDate: string;
  readonly toDate: string;
  readonly basis?: AccountingBasis;
  readonly budgetType?: BudgetType;
}

interface MonthlyActualRow {
  readonly accountId: number | string;
  readonly month: string;
  readonly credit: number | string | null;
  readonly debit: number | string | null;
  readonly account?: Pick<Account, 'accountNormal' | 'accountRootType'> | null;
}

export interface MonthlyBudgetActual {
  readonly accountId: number;
  readonly month: string;
  readonly credit: number;
  readonly debit: number;
  readonly accountNormal: string;
}

@Injectable()
export class BudgetPrefillRepository {
  constructor(
    @Inject(AccountTransaction.name)
    private readonly accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,
  ) {}

  /**
   * Returns debit and credit totals grouped by account and source month within
   * the requested date range. Applies the requested accounting basis and
   * budget type and includes each account's normal balance side.
   *
   * For balance sheet budgets, postings before the source period are included
   * in the first month's totals. This carries the opening balance forward once,
   * including for accounts with no activity during the source period.
   */
  public async getMonthlyActuals({
    fromDate,
    toDate,
    basis,
    budgetType,
  }: MonthlyActualsQuery): Promise<MonthlyBudgetActual[]> {
    const isBalanceSheet = budgetType === BudgetType.BalanceSheet;
    const monthExpression = isBalanceSheet
      ? raw("DATE_FORMAT(GREATEST(date, ?), '%Y-%m')", fromDate)
      : raw("DATE_FORMAT(date, '%Y-%m')");

    const query = this.accountTransactionModel()
      .query()
      .modify('filterByBasis', basis)
      .modify('sumationCreditDebit')
      .select(monthExpression.as('month'))
      .where('date', '<=', toDate)
      .groupBy('month')
      .withGraphFetched('account')
      .modifyGraph('account', (accountQuery) => {
        accountQuery.select('id', 'accountType');
      });

    if (isBalanceSheet) {
      const balanceSheetAccounts = this.accountModel()
        .query()
        .select('id')
        .whereIn('accountType', BALANCE_SHEET_ACCOUNT_TYPES);
      query.whereIn('accountId', balanceSheetAccounts);
    } else {
      query.where('date', '>=', fromDate);
    }

    const rows = await query.castTo<MonthlyActualRow[]>();
    const allowedRootTypes =
      budgetType && BUDGET_ACCOUNT_ROOT_TYPES[budgetType];

    return rows.flatMap(({ account, accountId, month, credit, debit }) => {
      if (
        !account ||
        (allowedRootTypes &&
          !allowedRootTypes.includes(account.accountRootType))
      ) {
        return [];
      }

      return [
        {
          accountId: Number(accountId),
          month,
          credit: Number(credit) || 0,
          debit: Number(debit) || 0,
          accountNormal: account.accountNormal,
        },
      ];
    });
  }
}
