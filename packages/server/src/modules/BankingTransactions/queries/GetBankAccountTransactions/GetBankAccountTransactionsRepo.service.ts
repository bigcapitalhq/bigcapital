import { Inject, Injectable, Scope } from '@nestjs/common';
import { ICashflowAccountTransactionsQuery } from '../../types/BankingTransactions.types';
import {
  bankFeedLinkColumns,
  groupMatchedBankTransactions,
  groupUncategorizedTransactions,
} from './_utils';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { UncategorizedBankTransaction } from '../../models/UncategorizedBankTransaction';
import { MatchedBankTransaction } from '@/modules/BankingMatching/models/MatchedBankTransaction';

@Injectable({ scope: Scope.REQUEST })
export class GetBankAccountTransactionsRepository {
  public query: ICashflowAccountTransactionsQuery;
  public transactions: AccountTransaction[];
  public sourcesByRef: ReturnType<typeof groupUncategorizedTransactions>;
  public matchesByRef: ReturnType<typeof groupMatchedBankTransactions>;
  public pagination: any;
  public openingBalance: number;

  /**
   * @param {TenantModelProxy<typeof AccountTransaction>} accountTransactionModel - Account transaction model.
   * @param {TenantModelProxy<typeof UncategorizedBankTransaction>} uncategorizedBankTransactionModel - Uncategorized transaction model
   * @param {TenantModelProxy<typeof MatchedBankTransaction>} matchedBankTransactionModel - Matched bank transaction model.
   */
  constructor(
    @Inject(AccountTransaction.name)
    private readonly accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransactionModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,

    @Inject(MatchedBankTransaction.name)
    private readonly matchedBankTransactionModel: TenantModelProxy<
      typeof MatchedBankTransaction
    >,
  ) {}

  /** Sets the account and page to read from the ledger. */
  setQuery(query: ICashflowAccountTransactionsQuery) {
    this.query = query;
  }

  /**
   * Loads the register page and the bank feed links for its postings.
   */
  async asyncInit() {
    await this.initCashflowAccountTransactions();
    await this.initCashflowAccountOpeningBalance();
    const refs = this.transactions.map(
      /** Identify postings by both model and ID across the two feed queries. */
      ({ referenceType, referenceId }): [string, number] => [
        referenceType,
        referenceId,
      ],
    );
    await this.initCategorizedTransactions(refs);
    await this.initMatchedTransactions(refs);
  }

  /**
   * Retrieves the account's ledger lines and their individual reconciliation links.
   */
  async initCashflowAccountTransactions() {
    const { results, pagination } = await this.accountTransactionModel()
      .query()
      .select('accounts_transactions.*', 'cleared.id as reconciledLineId')
      // A split posting can have both cleared and outstanding lines.
      .leftJoin(
        'bank_reconciliation_transactions as cleared',
        'cleared.account_transaction_id',
        'accounts_transactions.id',
      )
      .where('accounts_transactions.account_id', this.query.accountId)
      // Cash-basis rows repeat the accrual bank line; the balance skips them.
      .modify('filterByBasis', AccountingBasis.Accrual)
      .orderBy([
        { column: 'date', order: 'desc' },
        { column: 'accounts_transactions.created_at', order: 'desc' },
      ])
      .pagination(this.query.page - 1, this.query.pageSize);

    this.transactions = results;
    this.pagination = pagination;
  }

  /**
   * Retrieve the cashflow account opening balance.
   * @param {number} tenantId
   * @param {number} accountId
   * @param {IPaginationMeta} pagination
   * @return {Promise<number>}
   */
  async initCashflowAccountOpeningBalance(): Promise<void> {
    // Retrieve the opening balance of credit and debit balances.
    const openingBalancesSubquery = this.accountTransactionModel()
      .query()
      .where('account_id', this.query.accountId)
      .modify('filterByBasis', AccountingBasis.Accrual)
      .orderBy([
        { column: 'date', order: 'desc' },
        { column: 'created_at', order: 'desc' },
      ])
      .limit(this.pagination.total)
      .offset(this.pagination.pageSize * (this.pagination.page - 1));

    // Sumation of credit and debit balance.
    const openingBalances = await this.accountTransactionModel()
      .query()
      .sum('credit as credit')
      .sum('debit as debit')
      .from(openingBalancesSubquery.as('T'))
      .first();

    const openingBalance = openingBalances.debit - openingBalances.credit;

    this.openingBalance = openingBalance;
  }

  /**
   * Initialize the uncategorized transactions of the bank account.
   */
  private async initCategorizedTransactions(refs: [string, number][]) {
    const uncategorizedTransactions =
      await this.uncategorizedBankTransactionModel()
        .query()
        .select(...bankFeedLinkColumns, 'categorizeRefType', 'categorizeRefId')
        .whereInComposite(['categorizeRefType', 'categorizeRefId'], refs)
        .orderBy('id');

    this.sourcesByRef = groupUncategorizedTransactions(
      uncategorizedTransactions,
    );
  }

  /**
   * Initialize the matched bank transactions of the bank account.
   */
  private async initMatchedTransactions(
    refs: [string, number][],
  ): Promise<void> {
    const matchedBankTransactions = await this.matchedBankTransactionModel()
      .query()
      .select('referenceType', 'referenceId', 'uncategorizedTransactionId')
      .whereInComposite(['referenceType', 'referenceId'], refs)
      .orderBy('uncategorizedTransactionId');
    this.matchesByRef = groupMatchedBankTransactions(matchedBankTransactions);
  }
}
