import { Inject, Injectable } from '@nestjs/common';
import { BankTransaction } from '../models/BankTransaction';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import {
  bankFeedLinkColumns,
  getBankTransactionFeedLink,
} from './GetBankAccountTransactions/_utils';
import { BankTransactionTransformer } from './BankTransactionTransformer';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class GetBankTransactionService {
  /**
   * Provides the tenant cashflows and detail formatter.
   */
  constructor(
    @Inject(BankTransaction.name)
    private readonly bankTransactionModel: TenantModelProxy<
      typeof BankTransaction
    >,

    private readonly transformer: TransformerInjectable,
  ) {}

  /**
   * Returns the cashflow and the live feed and reconciliation links controlling its actions.
   */
  public async getBankTransaction(cashflowTransactionId: number) {
    const cashflow = this.bankTransactionModel();
    const transaction = await cashflow
      .query()
      .findById(cashflowTransactionId)
      .select(
        '*',
        cashflow
          .relatedQuery('matchedBankTransaction')
          .min('uncategorizedTransactionId')
          .as('matchedFeedId'),
        cashflow
          .relatedQuery('reconciliationTransactions')
          .min('id')
          .as('reconciledLineId'),
      )
      .withGraphFetched('categorizedBankTransactions')
      .modifyGraph(
        'categorizedBankTransactions',
        /** Use the same first source and group-wide flags as the register. */
        (query) => query.select(...bankFeedLinkColumns).orderBy('id'),
      )
      .withGraphFetched('entries.cashflowAccount')
      .withGraphFetched('entries.creditAccount')
      .withGraphFetched('transactions.account')
      .withGraphFetched('transactions.contact')
      .throwIfNotFound();

    const {
      categorizedBankTransactions,
      matchedFeedId,
      reconciledLineId,
      ...detail
    } = await this.transformer.transform(
      transaction,
      new BankTransactionTransformer(),
    );
    return {
      ...detail,
      ...getBankTransactionFeedLink(categorizedBankTransactions, matchedFeedId),
      isReconciled: reconciledLineId != null,
    };
  }
}
