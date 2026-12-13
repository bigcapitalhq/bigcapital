import type { ApiFetcher } from "../fetch-utils";
import type { paths } from "../schema";
import type {
  OpForPath,
  OpQueryParams,
  OpResponseBody,
  OpResponseBodyTable,
} from "../utils";

export const EXPENSE_DETAILS_ROUTE =
  "/api/reports/expense-details" as const satisfies keyof paths;

type Op = OpForPath<typeof EXPENSE_DETAILS_ROUTE, "get">;

export type ExpenseDetailsReportQuery = OpQueryParams<Op>;
export type ExpenseDetailsReportResponse = OpResponseBody<Op>;
export type ExpenseDetailsTableResponse = OpResponseBodyTable<Op>;

function requestReport(
  fetcher: ApiFetcher,
  query: ExpenseDetailsReportQuery,
  accept: string,
) {
  const get = fetcher.path(EXPENSE_DETAILS_ROUTE).method("get").create();
  return get(query, { headers: { accept } });
}

export async function fetchExpenseDetails(
  fetcher: ApiFetcher,
  query: ExpenseDetailsReportQuery,
): Promise<ExpenseDetailsReportResponse> {
  const { data } = await requestReport(fetcher, query, "application/json");
  return data;
}

export async function fetchExpenseDetailsTable(
  fetcher: ApiFetcher,
  query: ExpenseDetailsReportQuery,
): Promise<ExpenseDetailsTableResponse> {
  const { data } = await requestReport(fetcher, query, "application/json+table");
  return data as unknown as ExpenseDetailsTableResponse;
}

export async function fetchExpenseDetailsCsv(
  fetcher: ApiFetcher,
  query: ExpenseDetailsReportQuery,
): Promise<string> {
  const { data } = await requestReport(fetcher, query, "application/csv");
  return data as unknown as string;
}

export async function fetchExpenseDetailsXlsx(
  fetcher: ApiFetcher,
  query: ExpenseDetailsReportQuery,
): Promise<Blob> {
  const { data } = await requestReport(fetcher, query, "application/xlsx");
  return data as unknown as Blob;
}

export async function fetchExpenseDetailsPdf(
  fetcher: ApiFetcher,
  query: ExpenseDetailsReportQuery,
): Promise<Blob> {
  const { data } = await requestReport(fetcher, query, "application/pdf");
  return data as unknown as Blob;
}
