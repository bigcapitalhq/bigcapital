import type { ApiFetcher } from "./fetch-utils";
import type { components, paths } from "./schema";
import type { OpForPath, OpQueryParams } from "./utils";

export const DOCUMENT_INBOX_ROUTES = {
  SUMMARY: "/api/document-inbox",
  ADDRESS: "/api/document-inbox/address",
  SETTINGS: "/api/document-inbox/settings",
  VERIFICATION: "/api/document-inbox/verification",
  VERIFY: "/api/document-inbox/verify",
  MESSAGES: "/api/document-inbox/messages",
  PREVIEW: "/api/document-inbox/files/{id}/preview",
  RETRY: "/api/document-inbox/files/{id}/retry",
  SUBMIT: "/api/document-inbox/submit",
  DISCARD: "/api/document-inbox/discard",
} as const satisfies Record<string, keyof paths>;

type Schemas = components["schemas"];
export type DocumentInboxDto = Schemas["DocumentInboxDto"];
export type ReceivedMessagesDto = Schemas["ReceivedMessagesDto"];
export type ReceivedMessageDto = Schemas["ReceivedMessageDto"];
export type ReceivedFileDto = Schemas["ReceivedFileDto"];
export type InboxActionResultDto = Schemas["InboxActionResultDto"];
export type InboxSettingsAction = Schemas["InboxSettingsDto"]["action"];
export type ReceivedMessagesQuery = OpQueryParams<
  OpForPath<typeof DOCUMENT_INBOX_ROUTES.MESSAGES, "get">
>;

/** Retrieve the current membership's receiving address and file counts. */
export async function fetchDocumentInbox(
  fetcher: ApiFetcher,
  signal?: AbortSignal,
): Promise<DocumentInboxDto> {
  const get = fetcher
    .path(DOCUMENT_INBOX_ROUTES.SUMMARY)
    .method("get")
    .create();
  const { data } = await get({}, { signal, cache: "no-store" });
  return data;
}

/** Provision a receiving address in the active organization. */
export async function createInboxAddress(fetcher: ApiFetcher): Promise<void> {
  await fetcher.path(DOCUMENT_INBOX_ROUTES.ADDRESS).method("post").create()({});
}

/** Rename the address prefix while leaving the random suffix and receiving domain on the server. */
export async function updateInboxAddress(
  fetcher: ApiFetcher,
  prefix: string,
): Promise<void> {
  await fetcher.path(DOCUMENT_INBOX_ROUTES.ADDRESS).method("patch").create()({
    prefix,
  });
}

/** Update a personal inbox without providing an arbitrary mailbox or owner. */
export async function updateInboxSettings(
  fetcher: ApiFetcher,
  action: InboxSettingsAction,
): Promise<void> {
  await fetcher.path(DOCUMENT_INBOX_ROUTES.SETTINGS).method("patch").create()({
    action,
  });
}

/** Request a confirmation code at the authenticated account's email address. */
export async function requestInboxVerification(
  fetcher: ApiFetcher,
): Promise<void> {
  await fetcher
    .path(DOCUMENT_INBOX_ROUTES.VERIFICATION)
    .method("post")
    .create()({});
}

/** Confirm ownership to enable automatic filing for future eligible messages. */
export async function verifyDocumentInbox(
  fetcher: ApiFetcher,
  code: string,
): Promise<void> {
  await fetcher.path(DOCUMENT_INBOX_ROUTES.VERIFY).method("post").create()({
    code,
  });
}

/** Page through recent receipts in the current account and workspace. */
export async function fetchReceivedMessages(
  fetcher: ApiFetcher,
  query: ReceivedMessagesQuery,
  signal?: AbortSignal,
): Promise<ReceivedMessagesDto> {
  const get = fetcher
    .path(DOCUMENT_INBOX_ROUTES.MESSAGES)
    .method("get")
    .create();
  const { data } = await get(query, { signal, cache: "no-store" });
  return data;
}

/** Fetch a private preview without a shareable storage URL. */
export async function fetchReceivedFile(
  fetcher: ApiFetcher,
  id: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const get = fetcher
    .path(DOCUMENT_INBOX_ROUTES.PREVIEW)
    .method("get")
    .create();
  const { data } = await get(
    { id },
    {
      headers: { accept: "application/pdf, image/png, image/jpeg" },
      signal,
      cache: "no-store",
    },
  );
  if (
    !(data instanceof Blob) ||
    !["application/pdf", "image/png", "image/jpeg"].includes(data.type)
  )
    throw new Error("Expected a document preview.");
  return data;
}

/** Restart processing for one failed attachment. */
export async function retryReceivedFile(
  fetcher: ApiFetcher,
  id: number,
): Promise<void> {
  await fetcher.path(DOCUMENT_INBOX_ROUTES.RETRY).method("post").create()({
    id,
  });
}

/** Submit or discard selected attachments while retaining per-item results. */
export async function applyInboxSelection(
  fetcher: ApiFetcher,
  action: "submit" | "discard",
  fileIds: number[],
): Promise<InboxActionResultDto[]> {
  const route =
    action === "submit"
      ? DOCUMENT_INBOX_ROUTES.SUBMIT
      : DOCUMENT_INBOX_ROUTES.DISCARD;
  const post = fetcher.path(route).method("post").create();
  const { data } = await post({ fileIds });
  return data;
}
