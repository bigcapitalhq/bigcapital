import {
  Item as PlaidItem,
  Institution as PlaidInstitution,
  AccountBase as PlaidAccount,
  Transaction as PlaidTransaction,
  AccountType as PlaidAccountType,
} from 'plaid';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { IAccountCreateDTO } from '@/interfaces/Account';
import { CreateUncategorizedTransactionDTO } from '../BankingCategorize/types/BankingCategorize.types';

/**
 * Retrieves the system account type from the given Plaid account type.
 * @param {PlaidAccountType} plaidAccountType
 * @returns {string}
 */
const getAccountTypeFromPlaidAccountType = (
  plaidAccountType: PlaidAccountType,
) => {
  if (plaidAccountType === PlaidAccountType.Credit) {
    return ACCOUNT_TYPE.CREDIT_CARD;
  }
  return ACCOUNT_TYPE.BANK;
};

/**
 * Transformes the Plaid account to create cashflow account DTO.
 * @param {PlaidItem} item - Plaid item.
 * @param {PlaidInstitution} institution - Plaid institution.
 * @param {PlaidAccount} plaidAccount - Plaid account.
 * @returns {IAccountCreateDTO}
 */
export const transformPlaidAccountToCreateAccount = (
  item: PlaidItem,
  institution: PlaidInstitution,
  plaidAccount: PlaidAccount,
): IAccountCreateDTO => {
  return {
    name: `${institution.name} - ${plaidAccount.name}`,
    code: '',
    description: plaidAccount.official_name,
    currencyCode: plaidAccount.balances.iso_currency_code,
    accountType: getAccountTypeFromPlaidAccountType(plaidAccount.type),
    active: true,
    bankBalance: plaidAccount.balances.current,
    accountMask: plaidAccount.mask,
    plaidAccountId: plaidAccount.account_id,
    plaidItemId: item.item_id,
  };
};

/**
 * The maximum length of the uncategorized transaction `varchar` columns
 * (`payee` and `reference_no`).
 */
const UNCATEGORIZED_TRANSACTION_VARCHAR_MAX_LENGTH = 255;

/**
 * Truncates the given value to the maximum length allowed by the
 * uncategorized transaction `varchar` columns.
 * @param {string|null|undefined} value - The value to truncate.
 * @returns {string|undefined}
 */
const truncateTransactionString = (
  value: string | null | undefined,
): string | undefined => {
  if (value === null || value === undefined) {
    return;
  }
  // Slice by code points instead of UTF-16 code units to avoid splitting
  // multi-byte characters.
  return Array.from(value)
    .slice(0, UNCATEGORIZED_TRANSACTION_VARCHAR_MAX_LENGTH)
    .join('');
};

/**
 * Map the bank transaction and its signed amount to a feed row.
 * @param {number} cashflowAccountId - Cashflow account ID.
 * @param {PlaidTransaction} transaction - Plaid transaction.
 * @returns {CreateUncategorizedTransactionDTO}
 */
export const transformPlaidTrxsToCashflowCreate = (
  cashflowAccountId: number,
  transaction: PlaidTransaction,
): CreateUncategorizedTransactionDTO => {
  return {
    date: transaction.date,

    // Plaid: Positive values when money moves out of the account; negative values
    // when money moves in. For example, debit card purchases are positive;
    // credit card payments, direct deposits, and refunds are negative.
    amount: -transaction.amount,

    description: transaction.name,
    payee: truncateTransactionString(
      transaction.payment_meta?.payee ?? transaction.merchant_name,
    ),
    currencyCode: transaction.iso_currency_code,
    accountId: cashflowAccountId,
    referenceNo: truncateTransactionString(
      transaction.payment_meta?.reference_number,
    ),
    plaidTransactionId: transaction.transaction_id,
    pending: transaction.pending,
    pendingPlaidTransactionId: transaction.pending_transaction_id,
  };
};
