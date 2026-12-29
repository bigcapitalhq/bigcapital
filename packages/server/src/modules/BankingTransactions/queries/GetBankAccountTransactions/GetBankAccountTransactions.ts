import * as R from 'ramda';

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

export class GetBankAccountTransactions extends FinancialSheet {
  private runningBalance: any;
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
  private transactionNode = (transaction: any): ICashflowAccountTransaction => {
    const ref = `${transaction.referenceType}-${transaction.referenceId}`;
    const { status, uncategorizedTransactionId } = getBankTransactionFeedLink(
      this.repo.uncategorizedTransactionsMapByRef.get(ref)?.[0]?.id,
      this.repo.matchedBankTransactionsMapByRef.get(ref)?.[0]
        ?.uncategorizedTransactionId,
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
      status,
      formattedStatus: formatBankTransactionsStatus(status),
      isReconciled: transaction.reconciledLineId != null,
      uncategorizedTransactionId,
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

    const biggerThanZero = R.lt(0, amount);
    const lowerThanZero = R.gt(0, amount);

    const absAmount = Math.abs(amount);

    R.when(R.always(biggerThanZero), this.runningBalance.decrement)(absAmount);
    R.when(R.always(lowerThanZero), this.runningBalance.increment)(absAmount);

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
   * Transformes the given account transaction to cashflow report transaction.
   * @param {ICashflowAccountTransaction} transaction
   * @returns {ICashflowAccountTransaction}
   */
  private transactionTransformer = (
    transaction: ICashflowAccountTransaction,
  ): ICashflowAccountTransaction => {
    return R.compose(
      this.transactionBalance,
      this.transactionRunningBalance,
      this.transactionNode,
    )(transaction);
  };

  /**
   * Retrieve the report transactions node.
   * @param {} transactions
   * @returns {ICashflowAccountTransaction[]}
   */
  private transactionsNode = (
    transactions: ICashflowAccountTransaction[],
  ): ICashflowAccountTransaction[] => {
    return R.map(this.transactionTransformer)(transactions);
  };

  /**
   * Retrieve the reprot data node.
   * @returns {ICashflowAccountTransaction[]}
   */
  public reportData(): ICashflowAccountTransaction[] {
    return this.transactionsNode(this.repo.transactions);
  }
}
