import {
  AccountTransactionsResponse,
  IAccountsTransactionsFilter,
} from './Accounts.types';
import { AccountTransactionTransformer } from './AccountTransaction.transformer';
import { AccountTransaction } from './models/AccountTransaction.model';
import { Account } from './models/Account.model';
import { Inject, Injectable } from '@nestjs/common';
import { TransformerInjectable } from '../Transformer/TransformerInjectable.service';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { AccountingBasis } from '@/common/types/AccountingBasis';

@Injectable()
export class GetAccountTransactionsService {
  constructor(
    private readonly transformer: TransformerInjectable,

    @Inject(AccountTransaction.name)
    private readonly accountTransaction: TenantModelProxy<
      typeof AccountTransaction
    >,

    @Inject(Account.name)
    private readonly account: TenantModelProxy<typeof Account>,
  ) {}

  /**
   * Retrieves a page of account postings in descending date and ID order.
   * @param filter Account and pagination options, defaulting to the first 50 postings.
   */
  public getAccountsTransactions = async (
    filter: IAccountsTransactionsFilter = {},
  ): Promise<AccountTransactionsResponse> => {
    const { accountId, page, pageSize } = filter;
    // Cash-basis rows repeat accrual lines; the account balance skips them.
    const query = this.accountTransaction()
      .query()
      .modify('filterByBasis', AccountingBasis.Accrual)
      .orderBy('date', 'DESC')
      .orderBy('id', 'DESC')
      .withGraphFetched('account')
      .withGraphFetched('contact');

    // Retrieve the given account or throw not found error.
    if (accountId != null) {
      await this.account().query().findById(accountId).throwIfNotFound();
      query.where('account_id', accountId);
    }

    const { results, pagination } = await query.pagination(
      (page ?? 1) - 1,
      pageSize ?? 50,
    );

    // Transform the account transaction.
    const data = await this.transformer.transform(
      results,
      new AccountTransactionTransformer(),
    );
    return { data, pagination };
  };
}
