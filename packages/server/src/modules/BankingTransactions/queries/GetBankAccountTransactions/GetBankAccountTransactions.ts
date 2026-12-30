import type { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';

import {
  ICashflowAccountTransaction,
  ICashflowAccountTransactionsQuery,
} from '../../types/BankingTransactions.types';
import { FinancialSheet } from '@/modules/FinancialStatements/common/FinancialSheet';
import {
  formatBankTransactionsStatus,
  getBankTransactionFeedLink,
} from './_utils';
import { GetBankAccountTransactionsRepository } from './GetBankAccountTransactionsRepo.service';
import { runningBalance } from '@/utils/running-balance';
import { I18nService } from 'nestjs-i18n';

type RegisterLine = AccountTransaction & { reconciledLineId?: number | null };

export class GetBankAccountTransactions extends FinancialSheet {
  private runningBalance: ReturnType<typeof runningBalance>;
  private query: ICashflowAccountTransactionsQuery;
  private repo: GetBankAccountTransactionsRepository;
  private i18n: I18nService;

  /**
   * Constructor method.
   * @param {IAccountTransaction[]} transactions -
   * @param {number} openingBalance -
   * @param {ICashflowAccountTransactionsQuery} query -
   * @param {string} dateFormat - The date format from organization settings.
   */
  constructor(
    repo: GetBankAccountTransactionsRepository,
    query: ICashflowAccountTransactionsQuery,
    i18n: I18nService,
    dateFormat?: string,
  ) {
    super();

    this.repo = repo;
    this.query = query;
    this.i18n = i18n;
    this.dateFormat = dateFormat || this.dateFormat;

    this.runningBalance = runningBalance(this.repo.openingBalance);
  }

  /**
   * Formats a ledger row with its reconciliation status and the underlying transaction's feed action.
   */
  private transactionNode = (
    transaction: RegisterLine,
  ): ICashflowAccountTransaction => {
    const ref = `${transaction.referenceType}-${transaction.referenceId}`;
    const feed = getBankTransactionFeedLink(
      this.repo.sourcesByRef[ref],
      this.repo.matchesByRef[ref]?.[0]?.uncategorizedTransactionId,
    );

    return {
      date: transaction.date,
      formattedDate: this.getDateFormatted(transaction.date),

      withdrawal: transaction.credit,
      deposit: transaction.debit,

      formattedDeposit: this.formatNumber(transaction.debit),
      formattedWithdrawal: this.formatNumber(transaction.credit),

      referenceId: transaction.referenceId,
      referenceType: transaction.referenceType,

      formattedTransactionType: this.i18n.t(transaction.referenceTypeFormatted),

      transactionNumber: transaction.transactionNumber,
      referenceNumber: transaction.referenceNumber,

      runningBalance: this.runningBalance.amount(),
      formattedRunningBalance: this.formatNumber(this.runningBalance.amount()),

      balance: 0,
      formattedBalance: '',
      ...feed,
      formattedStatus: formatBankTransactionsStatus(feed.status),
      isReconciled: transaction.reconciledLineId != null,
    };
  };

  /**
   * Associate cashflow transaction node with running balance attribute.
   * @param {IAccountTransaction} transaction
   * @returns {ICashflowAccountTransaction}
   */
  private transactionRunningBalance = (
    transaction: ICashflowAccountTransaction,
  ): ICashflowAccountTransaction => {
    const runningBalance = this.runningBalance.amount();

    const amount = transaction.deposit - transaction.withdrawal;

    if (amount > 0) this.runningBalance.decrement(amount);
    if (amount < 0) this.runningBalance.increment(-amount);

    return {
      ...transaction,
      runningBalance,
      formattedRunningBalance: this.formatNumber(runningBalance),
    };
  };

  /**
   * Associate to balance attribute to cashflow transaction node.
   * @param {ICashflowAccountTransaction} transaction
   * @returns {ICashflowAccountTransaction}
   */
  private transactionBalance = (
    transaction: ICashflowAccountTransaction,
  ): ICashflowAccountTransaction => {
    const balance = transaction.runningBalance;

    return {
      ...transaction,
      balance,
      formattedBalance: this.formatNumber(balance),
    };
  };

  /**
   * Transforms a ledger line into a register row with its balance.
   * @param {RegisterLine} transaction
   * @returns {ICashflowAccountTransaction}
   */
  private transactionTransformer = (
    transaction: RegisterLine,
  ): ICashflowAccountTransaction => {
    const row = this.transactionNode(transaction);
    return this.transactionBalance(this.transactionRunningBalance(row));
  };

  /**
   * Retrieve the report transactions node.
   * @param {} transactions
   * @returns {ICashflowAccountTransaction[]}
   */
  private transactionsNode = (
    transactions: RegisterLine[],
  ): ICashflowAccountTransaction[] => {
    return transactions.map(this.transactionTransformer);
  };

  /**
   * Returns the register rows in ledger order.
   * @returns {ICashflowAccountTransaction[]}
   */
  public reportData(): ICashflowAccountTransaction[] {
    return this.transactionsNode(this.repo.transactions);
  }
}
