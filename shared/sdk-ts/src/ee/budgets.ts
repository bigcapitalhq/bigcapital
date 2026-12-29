import type { ApiFetcher } from "../fetch-utils";
import { paths } from "../schema";
import { OpForPath, OpQueryParams, OpRequestBody, OpResponseBody } from "../utils";

export const BUDGETS_ROUTES = {
  LIST: "/api/budgets",
  BY_ID: "/api/budgets/{id}",
  BULK_DELETE: "/api/budgets/bulk-delete",
  PREFILL: "/api/budgets/prefill",
  ACCOUNTS: "/api/budgets/accounts",
} as const satisfies Record<string, keyof paths>;

export type BudgetsListResponse = OpResponseBody<
  OpForPath<typeof BUDGETS_ROUTES.LIST, "get">
>;
export type Budget = OpResponseBody<
  OpForPath<typeof BUDGETS_ROUTES.BY_ID, "get">
>;
export type BudgetType = NonNullable<Budget["budgetType"]>;
export type GetBudgetsQuery = OpQueryParams<
  OpForPath<typeof BUDGETS_ROUTES.LIST, "get">
>;
export type BulkDeleteBudgetsBody = OpRequestBody<
  OpForPath<typeof BUDGETS_ROUTES.BULK_DELETE, "post">
>;

/**
 * A single budget entry as accepted by the create/edit endpoints.
 */
export interface BudgetEntryInput {
  accountId: number;
  date: string;
  amount: number;
}

/**
 * The create budget request body.
 *
 * The generated OpenAPI schema types date fields as `Record<string, never>`.
 * These explicit request types keep the SDK ergonomic for callers.
 */
export interface CreateBudgetBody {
  name: string;
  budgetType?: BudgetType;
  description?: string;
  fromDate: string;
  toDate: string;
  entries: BudgetEntryInput[];
}

export type EditBudgetBody = Omit<CreateBudgetBody, "budgetType">;

type BudgetPrefillOperation = OpForPath<typeof BUDGETS_ROUTES.PREFILL, "get">;
export type GetBudgetPrefillQuery = OpQueryParams<BudgetPrefillOperation>;
export type BudgetPrefillResponse = OpResponseBody<BudgetPrefillOperation>;
export type BudgetPrefillEntry = BudgetPrefillResponse["entries"][number];

type BudgetAccountsOperation = OpForPath<typeof BUDGETS_ROUTES.ACCOUNTS, "get">;
export type GetBudgetAccountsQuery = OpQueryParams<BudgetAccountsOperation>;
export type BudgetAccountsResponse = OpResponseBody<BudgetAccountsOperation>;
export type BudgetAccountTreeRow = BudgetAccountsResponse["balanceSheet"][number];
export type BudgetAccount = NonNullable<BudgetAccountTreeRow["account"]>;

/**
 * Fetches the account trees available for budget entries.
 */
export async function fetchBudgetAccounts(
  fetcher: ApiFetcher,
  query: GetBudgetAccountsQuery = {},
): Promise<BudgetAccountsResponse> {
  const get = fetcher.path(BUDGETS_ROUTES.ACCOUNTS).method("get").create();
  const { data } = await get(query);
  return data;
}

/**
 * Lists the budgets matching the supplied filters.
 */
export async function fetchBudgets(
  fetcher: ApiFetcher,
  query?: GetBudgetsQuery,
): Promise<BudgetsListResponse> {
  const get = fetcher.path(BUDGETS_ROUTES.LIST).method("get").create();
  const { data } = await (
    get as (params: GetBudgetsQuery) => Promise<{ data: BudgetsListResponse }>
  )(query ?? {});
  return data;
}

/**
 * Fetches a budget and its entries by ID.
 */
export async function fetchBudget(
  fetcher: ApiFetcher,
  id: number,
): Promise<Budget> {
  const get = fetcher.path(BUDGETS_ROUTES.BY_ID).method("get").create();
  const { data } = await get({ id });
  return data;
}

/**
 * Creates a budget with the supplied entries.
 */
export async function createBudget(
  fetcher: ApiFetcher,
  values: CreateBudgetBody,
): Promise<void> {
  const post = fetcher.path(BUDGETS_ROUTES.LIST).method("post").create();
  await post(values as never);
}

/**
 * Updates a budget and its entries.
 */
export async function editBudget(
  fetcher: ApiFetcher,
  id: number,
  values: EditBudgetBody,
): Promise<void> {
  const put = fetcher.path(BUDGETS_ROUTES.BY_ID).method("put").create();
  await put({ id, ...(values as object) } as never);
}

/**
 * Deletes a budget by ID.
 */
export async function deleteBudget(
  fetcher: ApiFetcher,
  id: number,
): Promise<void> {
  const del = fetcher.path(BUDGETS_ROUTES.BY_ID).method("delete").create();
  await (del as unknown as (params: { id: number }) => Promise<void>)({ id });
}

/**
 * Deletes the selected budgets.
 */
export async function bulkDeleteBudgets(
  fetcher: ApiFetcher,
  body: BulkDeleteBudgetsBody,
): Promise<void> {
  const post = fetcher.path(BUDGETS_ROUTES.BULK_DELETE).method("post").create();
  await post(body);
}

/**
 * Retrieves the budget entries prefilled from the previous years' actuals.
 */
export async function fetchBudgetPrefill(
  fetcher: ApiFetcher,
  query: GetBudgetPrefillQuery,
): Promise<BudgetPrefillResponse> {
  const get = fetcher.path(BUDGETS_ROUTES.PREFILL).method("get").create();
  const { data } = await get(query);
  return data;
}
