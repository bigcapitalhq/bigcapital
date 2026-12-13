import { Inject, Injectable } from '@nestjs/common';
import { raw } from 'objection';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import { ACCOUNT_ROOT_TYPE } from '@/constants/accounts';
import { AccountTypesUtils } from '@/libs/accounts-utils/AccountTypesUtils';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ExpensesByCategoryQueryDto } from './ExpensesByCategoryQuery.dto';

const expenseAccountTypes = AccountTypesUtils.getTypesByRootType(
  ACCOUNT_ROOT_TYPE.EXPENSE,
).map(({ key }) => key);

export interface ExpenseCategoryBalance {
  id: number;
  category: string;
  amount: string | number;
}

@Injectable()
export class ExpensesByCategoryRepository {
  constructor(
    @Inject(AccountTransaction.name)
    private readonly transactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,
  ) {}

  getCategoryTotals(
    { fromDate, toDate }: ExpensesByCategoryQueryDto,
    basis: AccountingBasis,
  ) {
    // Ledger debits and credits already include the posting's exchange rate.
    return this.transactionModel()
      .query()
      .joinRelated('account')
      .whereIn('account.accountType', expenseAccountTypes)
      .modify('filterByBasis', basis)
      .modify('filterDateRange', fromDate, toDate)
      .select(
        'account.id',
        'account.name as category',
        raw('SUM(COALESCE(??, 0) - COALESCE(??, 0))', 'debit', 'credit').as(
          'amount',
        ),
      )
      .groupBy('account.id', 'account.name')
      .orderBy('account.name')
      .orderBy('account.id')
      .toKnexQuery<ExpenseCategoryBalance>();
  }
}
