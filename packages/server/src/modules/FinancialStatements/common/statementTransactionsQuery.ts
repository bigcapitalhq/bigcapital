import type { MomentInput } from 'moment';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import type { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

interface StatementTransactionFilters {
  fromDate?: MomentInput;
  toDate: MomentInput;
  groupBy?: string;
  basis?: AccountingBasis;
  branchesIds?: number[];
}

/**
 * Retrieves account debit and credit totals within the statement's ledger scope.
 */
export const statementTransactionsQuery = (
  accountTransactionModel: TenantModelProxy<typeof AccountTransaction>,
  filters: StatementTransactionFilters,
) =>
  accountTransactionModel()
    .query()
    .onBuild((query) => {
      query.modify('sumationCreditDebit');
      query.modify('filterDateRange', filters.fromDate, filters.toDate);
      query.modify('filterByBasis', filters.basis);
      query.withGraphFetched('account');

      if (filters.groupBy !== undefined) {
        query.modify('groupByDateFormat', filters.groupBy);
      }
      if (filters.branchesIds?.length) {
        query.modify('filterByBranches', filters.branchesIds);
      }
    });
