import type { ApiFetcher } from "../fetch-utils";
import type { paths } from "../schema";
import type {
  OpForPath,
  OpQueryParams,
  OpResponseBody,
  OpResponseBodyTable,
} from "../utils";

export const EXPENSES_BY_CATEGORY_ROUTE =
  "/api/reports/expenses-by-category" as const satisfies keyof paths;

type Op = OpForPath<typeof EXPENSES_BY_CATEGORY_ROUTE, "get">;

export type ExpensesByCategoryReportQuery = OpQueryParams<Op>;
export type ExpensesByCategoryReportResponse = OpResponseBody<Op>;
export type ExpensesByCategoryTableResponse = OpResponseBodyTable<Op>;

function requestReport(
  fetcher: ApiFetcher,
  query: ExpensesByCategoryReportQuery,
  accept: string,
) {
  const get = fetcher.path(EXPENSES_BY_CATEGORY_ROUTE).method("get").create();
  return get(query, { headers: { accept } });
}

export async function fetchExpensesByCategory(
  fetcher: ApiFetcher,
  query: ExpensesByCategoryReportQuery,
): Promise<ExpensesByCategoryReportResponse> {
  const { data } = await requestReport(fetcher, query, "application/json");
  return data;
}

export async function fetchExpensesByCategoryTable(
  fetcher: ApiFetcher,
  query: ExpensesByCategoryReportQuery,
): Promise<ExpensesByCategoryTableResponse> {
  const { data } = await requestReport(fetcher, query, "application/json+table");
  return data as unknown as ExpensesByCategoryTableResponse;
}

export async function fetchExpensesByCategoryCsv(
  fetcher: ApiFetcher,
  query: ExpensesByCategoryReportQuery,
): Promise<string> {
  const { data } = await requestReport(fetcher, query, "application/csv");
  return data as unknown as string;
}

export async function fetchExpensesByCategoryXlsx(
  fetcher: ApiFetcher,
  query: ExpensesByCategoryReportQuery,
): Promise<Blob> {
  const { data } = await requestReport(fetcher, query, "application/xlsx");
  return data as unknown as Blob;
}

export async function fetchExpensesByCategoryPdf(
  fetcher: ApiFetcher,
  query: ExpensesByCategoryReportQuery,
): Promise<Blob> {
  const { data } = await requestReport(fetcher, query, "application/pdf");
  return data as unknown as Blob;
}
