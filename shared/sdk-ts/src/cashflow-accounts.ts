import type { ApiFetcher } from './fetch-utils';
import type { components, paths } from './schema';
import { OpForPath, OpQueryParams, OpRequestBody, OpResponseBody } from './utils';

export const BANKING_ACCOUNTS_ROUTES = {
  LIST: '/api/banking/accounts',
  DETAIL: '/api/banking/accounts/{id}',
  SUMMARY: '/api/banking/accounts/{bankAccountId}/summary',
  TRANSACTIONS: '/api/banking/transactions',
  TRANSACTION_BY_ID: '/api/banking/transactions/{id}',
  UNCATEGORIZED_BY_ACCOUNT: '/api/banking/uncategorized/accounts/{accountId}',
  UNCATEGORIZED_BY_ID: '/api/banking/uncategorized/{uncategorizedTransactionId}',
  CATEGORIZE: '/api/banking/categorize',
  BANK_UPDATE: '/api/banking/categorize/{uncategorizedTransactionId}/bank-update',
  UNCATEGORIZE: '/api/banking/categorize/{id}',
} as const satisfies Record<string, keyof paths>;

export type BankUpdateReviewDto = components['schemas']['BankUpdateReviewDto'];
export type BankUpdateRowDto = components['schemas']['BankUpdateRowDto'];
export type ResolveBankUpdateDto = components['schemas']['ResolveBankUpdateDto'];

/** Fetch all source rows and the original posting for a bank correction. */
export async function fetchBankUpdateReview(
  fetcher: ApiFetcher,
  uncategorizedTransactionId: number,
  signal?: AbortSignal,
): Promise<BankUpdateReviewDto> {
  const get = fetcher.path(BANKING_ACCOUNTS_ROUTES.BANK_UPDATE).method('get').create();
  const { data } = await get({ uncategorizedTransactionId }, { signal });
  return data;
}

/** Resolve only the versions of the bank changes shown to the reviewer. */
export async function resolveBankUpdate(
  fetcher: ApiFetcher,
  uncategorizedTransactionId: number,
  body: ResolveBankUpdateDto,
): Promise<void> {
  const post = fetcher.path(BANKING_ACCOUNTS_ROUTES.BANK_UPDATE).method('post').create();
  await post({ ...body, uncategorizedTransactionId });
}

export type BankingAccountsListResponse = OpResponseBody<OpForPath<typeof BANKING_ACCOUNTS_ROUTES.LIST, 'get'>>;

export type BankingAccountDetailResponse = OpResponseBody<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.DETAIL, 'get'>
>;

/** Query params for GET /api/banking/accounts. */
export type GetBankingAccountsQuery = OpQueryParams<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.LIST, 'get'>
>;

/** The register returns { transactions, pagination } for the requested account. */
export type BankingTransactionsListResponse = OpResponseBody<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.TRANSACTIONS, 'get'>
>;

/** List row for GET /api/banking/transactions. */
export type BankingTransactionResponse = BankingTransactionsListResponse['transactions'][number];

/** Response for GET /api/banking/transactions/{id}. */
export type BankingTransactionDetailResponse = OpResponseBody<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.TRANSACTION_BY_ID, 'get'>
>;

/** Response for GET /api/banking/uncategorized/{uncategorizedTransactionId}. */
export type UncategorizedTransactionResponse = OpResponseBody<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.UNCATEGORIZED_BY_ID, 'get'>
>;

/** Bank account summary response (schema does not define response body). */
export interface BankingAccountSummaryResponse {
  name: string;
  totalUncategorizedTransactions: number;
  totalRecognizedTransactions: number;
}

export async function fetchBankingAccounts(
  fetcher: ApiFetcher,
  query?: GetBankingAccountsQuery,
): Promise<BankingAccountsListResponse> {
  const get = fetcher.path(BANKING_ACCOUNTS_ROUTES.LIST).method('get').create();
  const { data } = await get(query ?? {});
  return data;
}

export async function fetchBankingAccount(
  fetcher: ApiFetcher,
  id: number,
): Promise<BankingAccountDetailResponse> {
  const get = fetcher.path(BANKING_ACCOUNTS_ROUTES.DETAIL).method('get').create();
  const { data } = await get({ id });
  return data;
}

export async function fetchBankingAccountSummary(
  fetcher: ApiFetcher,
  bankAccountId: number
): Promise<BankingAccountSummaryResponse> {
  const get = fetcher.path(BANKING_ACCOUNTS_ROUTES.SUMMARY).method('get').create();
  const { data } = await get({ bankAccountId });
  return data as BankingAccountSummaryResponse;
}

/** Query params for GET /api/banking/transactions. */
export type GetBankingTransactionsQuery = OpQueryParams<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.TRANSACTIONS, 'get'>
>;

/** Query params for GET /api/banking/uncategorized/accounts/{accountId}. */
export type GetUncategorizedTransactionsQuery = OpQueryParams<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.UNCATEGORIZED_BY_ACCOUNT, 'get'>
>;

/** Body for POST /api/banking/transactions. */
export type CreateBankingTransactionBody = OpRequestBody<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.TRANSACTIONS, 'post'>
>;

/** Body for POST /api/banking/categorize. */
export type CategorizeTransactionBody = OpRequestBody<
  OpForPath<typeof BANKING_ACCOUNTS_ROUTES.CATEGORIZE, 'post'>
>;

export async function fetchBankingTransactions(
  fetcher: ApiFetcher,
  query: GetBankingTransactionsQuery
): Promise<BankingTransactionsListResponse> {
  const get = fetcher.path(BANKING_ACCOUNTS_ROUTES.TRANSACTIONS).method('get').create();
  const { data } = await get(query);
  return data;
}

export async function getBankingTransaction(
  fetcher: ApiFetcher,
  id: string | number
): Promise<BankingTransactionDetailResponse> {
  const get = fetcher.path(BANKING_ACCOUNTS_ROUTES.TRANSACTION_BY_ID).method('get').create();
  const { data } = await get({ id: String(id) });
  return data;
}

export async function createBankingTransaction(
  fetcher: ApiFetcher,
  body: CreateBankingTransactionBody
): Promise<void> {
  const post = fetcher.path(BANKING_ACCOUNTS_ROUTES.TRANSACTIONS).method('post').create();
  await post(body);
}

export async function deleteBankingTransaction(
  fetcher: ApiFetcher,
  id: string | number
): Promise<void> {
  const del = fetcher.path(BANKING_ACCOUNTS_ROUTES.TRANSACTION_BY_ID).method('delete').create();
  await del({ id: String(id) });
}

export async function fetchUncategorizedTransactions(
  fetcher: ApiFetcher,
  accountId: number,
  query: GetUncategorizedTransactionsQuery
): Promise<{ data?: unknown[]; pagination: { page: number; pageSize: number; total: number } }> {
  const get = fetcher
    .path(BANKING_ACCOUNTS_ROUTES.UNCATEGORIZED_BY_ACCOUNT)
    .method('get')
    .create();
  const { data } = await get({ accountId, ...query });
  return data as { data?: unknown[]; pagination: { page: number; pageSize: number; total: number } };
}

export async function getUncategorizedTransaction(
  fetcher: ApiFetcher,
  uncategorizedTransactionId: number
): Promise<UncategorizedTransactionResponse> {
  const get = fetcher
    .path(BANKING_ACCOUNTS_ROUTES.UNCATEGORIZED_BY_ID)
    .method('get')
    .create();
  const { data } = await get({ uncategorizedTransactionId });
  return data;
}

/**
 * Categorize multiple transactions at once (bulk operation).
 */
export async function categorizeTransactionsBulk(
  fetcher: ApiFetcher,
  body: CategorizeTransactionBody
): Promise<void> {
  const post = fetcher.path(BANKING_ACCOUNTS_ROUTES.CATEGORIZE).method('post').create();
  await post(body);
}

export async function uncategorizeTransaction(
  fetcher: ApiFetcher,
  id: number
): Promise<void> {
  const del = fetcher.path(BANKING_ACCOUNTS_ROUTES.UNCATEGORIZE).method('delete').create();
  await del({ id });
}

// ============================================
// Cashflow-named aliases for backward compatibility
// ============================================

/** Type aliases for cashflow naming convention */
export type CreateCashflowTransactionBody = CreateBankingTransactionBody;
export type CashflowAccountTransactionsQuery = GetBankingTransactionsQuery;
export type CashflowAccountUncategorizedTransactionsQuery = GetUncategorizedTransactionsQuery;

/**
 * Fetch cashflow accounts (alias for fetchBankingAccounts).
 */
export async function fetchCashflowAccounts(
  fetcher: ApiFetcher,
  query?: GetBankingAccountsQuery,
): Promise<BankingAccountsListResponse> {
  return fetchBankingAccounts(fetcher, query);
}

/**
 * Create a cashflow transaction (alias for createBankingTransaction).
 */
export const createCashflowTransaction = createBankingTransaction;

/**
 * Fetch a single cashflow transaction (alias for getBankingTransaction).
 */
export const fetchCashflowTransaction = getBankingTransaction;

/**
 * Delete a cashflow transaction (alias for deleteBankingTransaction).
 */
export const deleteCashflowTransaction = deleteBankingTransaction;

/**
 * Fetch account transactions with accountId included in query (wrapper for fetchBankingTransactions).
 */
export async function fetchAccountTransactionsInfinity(
  fetcher: ApiFetcher,
  accountId: number,
  query: GetBankingTransactionsQuery
): Promise<BankingTransactionsListResponse> {
  return fetchBankingTransactions(fetcher, { ...query, accountId });
}

/**
 * Fetch uncategorized transactions for an account (alias for fetchUncategorizedTransactions).
 */
export const fetchAccountUncategorizedTransactions = fetchUncategorizedTransactions;

/**
 * Fetch a single uncategorized transaction (alias for getUncategorizedTransaction).
 */
export const fetchUncategorizedTransaction = getUncategorizedTransaction;

/**
 * Categorize a single transaction by ID.
 */
export async function categorizeTransaction(
  fetcher: ApiFetcher,
  id: number,
  values: Omit<CategorizeTransactionBody, 'uncategorizedTransactionIds'>
): Promise<void> {
  return categorizeTransactionsBulk(fetcher, {
    ...values,
    uncategorizedTransactionIds: [id],
  } as CategorizeTransactionBody);
}
