import { withFormData, type ApiFetcher } from './fetch-utils';
import type { paths } from './schema';
import type { OpForPath, OpQueryParams, OpResponseBody } from './utils';

export const ATTACHMENTS_ROUTES = {
  LIST: '/api/attachments',
  BY_ID: '/api/attachments/{id}',
  LINKS: '/api/attachments/{id}/links',
  PRESIGNED_URL: '/api/attachments/{id}/presigned-url',
} as const satisfies Record<string, keyof paths>;

type ListOp = OpForPath<typeof ATTACHMENTS_ROUTES.LIST, 'get'>;
export type AttachmentsQuery = OpQueryParams<ListOp>;
export type AttachmentsResponse = OpResponseBody<ListOp>;
export type AttachmentDocument = AttachmentsResponse['documents'][number];
type LinksOp = OpForPath<typeof ATTACHMENTS_ROUTES.LINKS, 'get'>;
export type AttachmentLink = OpResponseBody<LinksOp>[number];

/**
 * Lists the tenant's uploaded documents in descending upload order.
 */
export async function fetchAttachments(
  fetcher: ApiFetcher,
  query: AttachmentsQuery = {}
): Promise<AttachmentsResponse> {
  const get = fetcher.path(ATTACHMENTS_ROUTES.LIST).method('get').create();
  const { data } = await get(query);
  return data;
}

/**
 * Lists the transactions the current user can open from an attachment.
 */
export async function fetchAttachmentLinks(
  fetcher: ApiFetcher,
  key: string,
  signal?: AbortSignal
): Promise<AttachmentLink[]> {
  const get = fetcher.path(ATTACHMENTS_ROUTES.LINKS).method('get').create();
  const { data } = await get({ id: key }, { signal });
  return data;
}

/**
 * Fetches the original bytes through the authenticated attachment endpoint.
 */
export async function fetchAttachmentBlob(
  fetcher: ApiFetcher,
  key: string,
  signal?: AbortSignal
): Promise<Blob> {
  const get = fetcher.path(ATTACHMENTS_ROUTES.BY_ID).method('get').create();
  const { data } = await get(
    { id: key },
    { headers: { accept: 'application/octet-stream' }, signal }
  );
  if (!(data instanceof Blob)) {
    throw new Error('Expected a file from the attachment endpoint.');
  }
  return data;
}

/** Response shape from POST /api/attachments (upload). Schema may not define it; server returns { data }. */
export interface UploadAttachmentResponse {
  id: number;
  key: string;
  mimeType: string;
  originName: string;
  size: number;
  createdAt: string;
}

/**
 * Upload an attachment via multipart/form-data. The generated typed fetcher's
 * JSON body serializer would turn a `FormData` instance into `"{}"` (dropping
 * the file entirely), so the body is smuggled through the `withFormData` init
 * property that the form-data middleware swaps back in before `fetch` runs.
 * Same pattern as `uploadImportFile`; keeps the call on the full middleware
 * pipeline (camelCase response transform, `ApiError` on failure).
 */
export async function uploadAttachment(
  fetcher: ApiFetcher,
  formData: FormData
): Promise<UploadAttachmentResponse> {
  const post = fetcher.path(ATTACHMENTS_ROUTES.LIST).method('post').create();
  const res = (await post({} as never, withFormData(formData))) as {
    data?: { data?: UploadAttachmentResponse };
  };
  const data = res?.data?.data;
  if (!data) {
    throw new Error('Upload attachment: no data in response');
  }
  return data;
}

export async function deleteAttachment(fetcher: ApiFetcher, id: string): Promise<void> {
  const del = fetcher.path(ATTACHMENTS_ROUTES.BY_ID).method('delete').create();
  await del({ id });
}

export interface AttachmentPresignedUrlResponse {
  presignedUrl: string;
}

export async function fetchAttachmentPresignedUrl(
  fetcher: ApiFetcher,
  id: string
): Promise<AttachmentPresignedUrlResponse> {
  const get = fetcher.path(ATTACHMENTS_ROUTES.PRESIGNED_URL).method('get').create();
  const { data } = await get({ id });
  return data as unknown as AttachmentPresignedUrlResponse;
}
