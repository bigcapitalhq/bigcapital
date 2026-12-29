import { Inject, Injectable } from '@nestjs/common';
import { raw } from 'objection';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { Expense } from '@/modules/Expenses/models/Expense.model';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import type { WithAccountingBasis } from '../../common/AccountingBasisService';
import type { ExpenseEntry } from './ExpenseDetails.types';
import type { ExpenseDetailsQueryDto } from './ExpenseDetailsQuery.dto';
import { EXPENSE_ACCOUNTS } from './_constants';
import { expenseTransactionType } from './_utils';

@Injectable()
export class ExpenseDetailsRepository {
  /**
   * Use the current tenant's ledger for expense queries.
   */
  constructor(
    @Inject(AccountTransaction.name)
    private readonly transactions: TenantModelProxy<typeof AccountTransaction>,
  ) {}

  /**
   * Select expense accounts under the organization's accounting basis.
   */
  private expenseEntries(basis: AccountingBasis) {
    return this.transactions()
      .query()
      .alias('entry')
      .joinRelated('account')
      .whereIn('account.accountType', EXPENSE_ACCOUNTS)
      .modify('filterByBasis', basis);
  }

  /**
   * Combine payment account names so split payments never duplicate a category.
   */
  private paidThrough(basis: AccountingBasis) {
    return this.transactions()
      .query()
      .alias('payment')
      .joinRelated('account')
      .modify('filterByBasis', basis)
      .whereColumn('payment.referenceType', 'entry.referenceType')
      .whereColumn('payment.referenceId', 'entry.referenceId')
      .where('payment.credit', '>', 0)
      .where((query) => {
        query
          .whereIn('account.accountType', [
            ACCOUNT_TYPE.BANK,
            ACCOUNT_TYPE.CASH,
            ACCOUNT_TYPE.CREDIT_CARD,
          ])
          .orWhereColumn('payment.accountId', 'expense.paymentAccountId');
      })
      .select(
        raw(
          "GROUP_CONCAT(DISTINCT ?? ORDER BY ?? SEPARATOR ', ')",
          'account.name',
          'account.name',
        ),
      )
      .as('paidThrough');
  }

  /**
   * Fetch one row per matching expense entry in date and ledger order.
   */
  public async getEntries({
    basis,
    fromDate,
    toDate,
    transactionType,
  }: WithAccountingBasis<ExpenseDetailsQueryDto>): Promise<ExpenseEntry[]> {
    const entries = this.expenseEntries(basis)
      .modify('filterDateRange', fromDate, toDate)
      .leftJoin(`${Expense.tableName} as expense`, (join) => {
        join
          .on('expense.id', 'entry.referenceId')
          .onVal('entry.referenceType', Expense.referenceType);
      })
      .select(
        'entry.id',
        'entry.date',
        'entry.referenceId',
        'entry.referenceType',
        'entry.transactionNumber',
        'entry.debit',
        'entry.credit',
        'account.name as category',
        expenseTransactionType().as('transactionType'),
        raw(
          'COALESCE(??, ??)',
          'expense.referenceNo',
          'entry.referenceNumber',
        ).as('referenceNumber'),
        this.paidThrough(basis),
      )
      .orderBy(['entry.date', 'entry.id']);

    if (transactionType) {
      entries.where(expenseTransactionType(), transactionType);
    }
    return entries.castTo<ExpenseEntry[]>();
  }

  /**
   * List available transaction types independently of the current filters.
   */
  public async getTransactionTypes(basis: AccountingBasis): Promise<string[]> {
    const types = await this.expenseEntries(basis).distinct(
      expenseTransactionType().as('transactionType'),
    );
    return types.map((row) => row.transactionType);
  }
}
