import type { ApiFetcher } from '../fetch-utils';
import type { paths } from '../schema';
import type { OpForPath, OpRequestBody, OpResponseBody } from '../utils';

const ROUTES = {
  list: '/api/manual-journal-templates',
  detail: '/api/manual-journal-templates/{id}',
  bulkDelete: '/api/manual-journal-templates/bulk-delete',
} as const satisfies Record<string, keyof paths>;

export type ManualJournalTemplate = OpResponseBody<
  OpForPath<typeof ROUTES.detail, 'get'>
>;
export type ManualJournalTemplateList = OpResponseBody<
  OpForPath<typeof ROUTES.list, 'get'>
>;
export type ManualJournalTemplateBody = OpRequestBody<
  OpForPath<typeof ROUTES.list, 'post'>
>;
export type BulkDeleteManualJournalTemplatesBody = OpRequestBody<
  OpForPath<typeof ROUTES.bulkDelete, 'post'>
>;

export async function fetchManualJournalTemplates(
  fetcher: ApiFetcher,
): Promise<ManualJournalTemplateList> {
  const get = fetcher.path(ROUTES.list).method('get').create();
  const { data } = await get({});
  return data;
}

export async function fetchManualJournalTemplate(
  fetcher: ApiFetcher,
  id: number,
): Promise<ManualJournalTemplate> {
  const get = fetcher.path(ROUTES.detail).method('get').create();
  const { data } = await get({ id });
  return data;
}

export async function createManualJournalTemplate(
  fetcher: ApiFetcher,
  values: ManualJournalTemplateBody,
): Promise<ManualJournalTemplate> {
  const post = fetcher.path(ROUTES.list).method('post').create();
  const { data } = await post(values);
  return data;
}

export async function editManualJournalTemplate(
  fetcher: ApiFetcher,
  id: number,
  values: ManualJournalTemplateBody,
): Promise<void> {
  const put = fetcher.path(ROUTES.detail).method('put').create();
  await put({ id, ...values });
}

export async function deleteManualJournalTemplate(
  fetcher: ApiFetcher,
  id: number,
): Promise<void> {
  const del = fetcher.path(ROUTES.detail).method('delete').create();
  await del({ id });
}

export async function bulkDeleteManualJournalTemplates(
  fetcher: ApiFetcher,
  body: BulkDeleteManualJournalTemplatesBody,
): Promise<void> {
  const post = fetcher.path(ROUTES.bulkDelete).method('post').create();
  await post(body);
}
