import { withFormData, type ApiFetcher } from './fetch-utils';
import type { components, operations, paths } from './schema';

const collection = '/api/banking/accounts/{accountId}/statement-imports';
const draft = `${collection}/{importId}` as const;

export const BANK_STATEMENT_IMPORT_ROUTES = {
  LIST: collection,
  DETAIL: draft,
  DOCUMENT: `${draft}/document`,
  ROWS: `${draft}/rows`,
  POST: `${draft}/post`,
  RETRY: `${draft}/retry`,
} as const satisfies Record<string, keyof paths>;

type Schemas = components['schemas'];
export type BankStatementDraftDto = Schemas['BankStatementDraftDto'];
export type BankStatementDraftRowDto = Schemas['BankStatementDraftRowDto'];
export type BankStatementDraftRowsDto = Schemas['BankStatementDraftRowsDto'];
export type BankStatementReviewSummaryDto =
  Schemas['BankStatementReviewSummaryDto'];
export type BankStatementRowEditDto = Schemas['BankStatementRowEditDto'];
export type BankStatementRowEditsDto = Schemas['BankStatementRowEditsDto'];
export type BankStatementReceiptDto = Schemas['BankStatementReceiptDto'];
export type PostBankStatementDto = Schemas['PostBankStatementDto'];
export type PostedStatementTransactionDto =
  Schemas['PostedStatementTransactionDto'];
export type BankStatementOCRCellsDto = Schemas['BankStatementOCRCellsDto'];
export type BankStatementOCRUsageDto = Schemas['BankStatementOCRUsageDto'];

/** List the uploader's private statements in descending ID order. */
export async function fetchBankStatementDrafts(
  fetcher: ApiFetcher,
  accountId: number,
  before?: number,
  signal?: AbortSignal,
): Promise<BankStatementDraftDto[]> {
  const get = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.LIST)
    .method('get')
    .create();
  const { data } = await get({ accountId, before }, { signal });
  return data;
}

/** Upload one statement through the SDK's multipart middleware and return its queued draft. */
export async function uploadBankStatement(
  fetcher: ApiFetcher,
  accountId: number,
  file: File,
): Promise<BankStatementDraftDto> {
  const form = new FormData();
  form.set('file', file);
  const post = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.LIST)
    .method('post')
    .create();
  // The fetcher's JSON-only argument type omits path parameters on multipart endpoints.
  const params: operations['BankStatementDraftController_upload']['parameters']['path'] =
    { accountId };
  const { data } = await post(params as never, withFormData(form));
  return data as BankStatementDraftDto;
}

/** Retrieve scan status and statement metadata without loading any transaction rows. */
export async function fetchBankStatementDraft(
  fetcher: ApiFetcher,
  accountId: number,
  importId: number,
  signal?: AbortSignal,
): Promise<BankStatementDraftDto> {
  const get = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.DETAIL)
    .method('get')
    .create();
  const { data } = await get({ accountId, importId }, { signal });
  return data;
}

/** Download the private original as binary data using the configured authentication headers. */
export async function fetchBankStatementDocument(
  fetcher: ApiFetcher,
  accountId: number,
  importId: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const get = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.DOCUMENT)
    .method('get')
    .create();
  const { data } = await get(
    { accountId, importId },
    {
      headers: { accept: 'application/pdf, image/png, image/jpeg' },
      cache: 'no-store',
      signal,
    },
  );
  if (
    !(data instanceof Blob) ||
    !['application/pdf', 'image/png', 'image/jpeg'].includes(data.type)
  ) {
    throw new Error('Expected a bank statement PDF or image.');
  }
  return data;
}

/** Load the review rows, duplicate decisions and totals for the current revision. */
export async function fetchBankStatementRows(
  fetcher: ApiFetcher,
  accountId: number,
  importId: number,
  signal?: AbortSignal,
): Promise<BankStatementDraftRowsDto> {
  const get = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.ROWS)
    .method('get')
    .create();
  const { data } = await get({ accountId, importId }, { signal });
  return data;
}

/** Save the reviewer's changes and return the server's updated revision and validation. */
export async function saveBankStatementRows(
  fetcher: ApiFetcher,
  accountId: number,
  importId: number,
  body: BankStatementRowEditsDto,
): Promise<BankStatementDraftRowsDto> {
  const patch = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.ROWS)
    .method('patch')
    .create();
  const { data } = await patch({ ...body, accountId, importId });
  return data;
}

/** Request another scan of the uploaded original after a failed attempt. */
export async function retryBankStatement(
  fetcher: ApiFetcher,
  accountId: number,
  importId: number,
): Promise<BankStatementDraftDto> {
  const post = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.RETRY)
    .method('post')
    .create();
  const { data } = await post({ accountId, importId });
  return data as BankStatementDraftDto;
}

/** Discard the private draft and request cleanup of its original document. */
export async function discardBankStatement(
  fetcher: ApiFetcher,
  accountId: number,
  importId: number,
): Promise<void> {
  const remove = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.DETAIL)
    .method('delete')
    .create();
  await remove({ accountId, importId });
}

/** Post the selected rows from the reviewed revision and return the bank feed receipt. */
export async function postBankStatement(
  fetcher: ApiFetcher,
  accountId: number,
  importId: number,
  body: PostBankStatementDto,
): Promise<BankStatementReceiptDto> {
  const post = fetcher
    .path(BANK_STATEMENT_IMPORT_ROUTES.POST)
    .method('post')
    .create();
  const { data } = await post({ ...body, accountId, importId });
  return data;
}
