import {
  discardBankStatement,
  fetchBankStatementDocument,
  fetchBankStatementDraft,
  fetchBankStatementDrafts,
  fetchBankStatementRows,
  postBankStatement,
  retryBankStatement,
  saveBankStatementRows,
  uploadBankStatement,
  type BankStatementDraftDto,
  type BankStatementRowEditsDto,
  type PostBankStatementDto,
} from '@bigcapital/sdk-ts';
import {
  skipToken,
  useInfiniteQuery,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  useAuthOrganizationId,
  useAuthUserId,
} from '../../state/authentication';
import { useApiFetcher } from '../../useRequest';
import { invalidateBankingQueries } from './invalidate-banking';

const privateRequest = { retry: false, gcTime: 0 } as const;

/** Isolate private queries and mutations by workspace, uploader and destination account. */
function useStatementKey(accountId: number) {
  const organizationId = useAuthOrganizationId();
  const userId = useAuthUserId();
  return ['bank-statement-imports', organizationId, userId, accountId] as const;
}

/** Block drawer dismissal during writes while allowing background scans to continue. */
export function useStatementWritePending(accountId: number) {
  const mutationKey = useStatementKey(accountId);
  return useIsMutating({ mutationKey }) > 0;
}

/** Build the request client and cache keys shared by a bank account's statement drafts. */
function useStatementScope(accountId: number) {
  const client = useQueryClient();
  const scope = useStatementKey(accountId);
  const [, organizationId, userId] = scope;
  const fetcher = useApiFetcher({
    enableCamelCaseTransform: true,
    suppressServerErrorToast: true,
  });
  const listKey = [...scope, 'list'] as const;

  /** Group the status, original and editable rows for one draft under the same key. */
  function draftKey(importId?: number) {
    return [...scope, 'draft', importId] as const;
  }

  /** Replace any previous scan status before polling the newly accepted attempt. */
  async function cacheScan(draft: BankStatementDraftDto) {
    const key = draftKey(draft.id);
    await client.cancelQueries({ queryKey: key, exact: true });
    client.setQueryData(key, draft);
    void client.invalidateQueries({ queryKey: listKey });
  }

  return {
    client,
    fetcher,
    listKey,
    draftKey,
    cacheScan,
    enabled: Boolean(organizationId && userId && accountId),
  };
}

/** Load older statements by ID without skipping records when a new upload arrives. */
export function useStatementDrafts(accountId: number) {
  const { fetcher, listKey, enabled } = useStatementScope(accountId);
  return useInfiniteQuery({
    ...privateRequest,
    queryKey: listKey,
    enabled,
    staleTime: 0,
    initialPageParam: undefined as number | undefined,
    /** Leave the cursor absent for the newest page. */
    queryFn: ({ pageParam, signal }) =>
      fetchBankStatementDrafts(fetcher, accountId, pageParam, signal),
    /** A short page exhausts the server's 50-record window. */
    getNextPageParam: (page) =>
      page.length === 50 ? page.at(-1)?.id : undefined,
  });
}

/** Poll an active scan and stop when review, posting or a terminal failure is reached. */
export function useStatementDraft(accountId: number, importId?: number) {
  const { fetcher, draftKey, enabled } = useStatementScope(accountId);
  return useQuery({
    ...privateRequest,
    queryKey: draftKey(importId),
    queryFn:
      enabled && importId
        ? /** Cancel polling requests when switching drafts. */
          ({ signal }) =>
            fetchBankStatementDraft(fetcher, accountId, importId, signal)
        : skipToken,
    staleTime: 0,
    /** Stop recurring requests after a failed status lookup so the UI can offer retry. */
    refetchInterval(query) {
      const { data, error } = query.state;
      if (error || !data) return false;
      return ['uploaded', 'queued', 'scanning'].includes(data.status)
        ? 2000
        : false;
    },
  });
}

/** Keep the review revision stable across focus and connectivity changes while editing. */
export function useStatementRows(accountId: number, importId?: number) {
  const { fetcher, draftKey, enabled } = useStatementScope(accountId);
  return useQuery({
    ...privateRequest,
    queryKey: [...draftKey(importId), 'rows'],
    queryFn:
      enabled && importId
        ? /** Request the saved corrections and duplicate checks for this draft. */
          ({ signal }) =>
            fetchBankStatementRows(fetcher, accountId, importId, signal)
        : skipToken,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Download the authenticated original once per preview and release its bytes on close. */
export function useStatementDocument(accountId: number, importId?: number) {
  const { fetcher, draftKey, enabled } = useStatementScope(accountId);
  return useQuery({
    ...privateRequest,
    queryKey: [...draftKey(importId), 'document'],
    queryFn:
      enabled && importId
        ? /** Abort any outstanding download when the preview unmounts. */
          ({ signal }) =>
            fetchBankStatementDocument(fetcher, accountId, importId, signal)
        : skipToken,
    staleTime: Infinity,
  });
}

/** Upload the selected file exactly once for each explicit scan request. */
export function useUploadStatement(accountId: number) {
  const { fetcher, listKey, cacheScan } = useStatementScope(accountId);
  return useMutation({
    ...privateRequest,
    mutationKey: [...listKey, 'upload'],
    /** Pass the original file to the SDK's multipart uploader. */
    mutationFn: (file: File) => uploadBankStatement(fetcher, accountId, file),
    onSuccess: cacheScan,
  });
}

/** Start another paid scan only on an explicit retry of the failed draft. */
export function useRetryStatement(accountId: number, importId: number) {
  const { fetcher, draftKey, cacheScan } = useStatementScope(accountId);
  return useMutation({
    ...privateRequest,
    mutationKey: [...draftKey(importId), 'retry'],
    /** Reuse the server's private copy of the original document. */
    mutationFn: () => retryBankStatement(fetcher, accountId, importId),
    onSuccess: cacheScan,
  });
}

/** Discard a draft and remove all cached data belonging to it. */
export function useDiscardStatement(accountId: number) {
  const { client, fetcher, listKey, draftKey } = useStatementScope(accountId);
  return useMutation({
    ...privateRequest,
    mutationKey: [...listKey, 'discard'],
    /** Discard only the requested upload from this bank account. */
    mutationFn: (importId: number) =>
      discardBankStatement(fetcher, accountId, importId),
    /** Drop stale scan requests and refresh the uploader's list. */
    onSuccess(_, importId) {
      client.removeQueries({ queryKey: draftKey(importId) });
      void client.invalidateQueries({ queryKey: listKey });
    },
  });
}

/** Save edits against the reviewed revision and replace the cache with server validation. */
export function useSaveStatementRows(accountId: number, importId: number) {
  const { client, fetcher, listKey, draftKey } = useStatementScope(accountId);
  const key = draftKey(importId);
  return useMutation({
    ...privateRequest,
    mutationKey: [...key, 'save'],
    /** Send only the edits and revision supplied by the reviewer. */
    mutationFn: (edits: BankStatementRowEditsDto) =>
      saveBankStatementRows(fetcher, accountId, importId, edits),
    /** Prevent an earlier read from overwriting the saved revision. */
    async onSuccess(saved) {
      await Promise.all([
        client.cancelQueries({ queryKey: key, exact: true }),
        client.cancelQueries({ queryKey: [...key, 'rows'] }),
      ]);
      client.setQueryData([...key, 'rows'], saved);
      client.setQueryData<BankStatementDraftDto>(
        key,
        /** Keep the poll response consistent with appended rows. */
        (draft) =>
          draft && {
            ...draft,
            revision: saved.revision,
            rowCount: saved.rows.length,
          },
      );
      void client.invalidateQueries({ queryKey: listKey });
    },
  });
}

/** Post a reviewed selection and refresh the bank feed, counts and draft history. */
export function usePostStatement(accountId: number, importId: number) {
  const { client, fetcher, listKey, draftKey } = useStatementScope(accountId);
  const key = draftKey(importId);
  return useMutation({
    ...privateRequest,
    mutationKey: [...key, 'post'],
    /** Include only the duplicate confirmations from the reviewed revision. */
    mutationFn: (body: PostBankStatementDto) =>
      postBankStatement(fetcher, accountId, importId, body),
    /** Replace the review state with posted metadata before refreshing banking data. */
    async onSuccess(receipt) {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<BankStatementDraftDto>(
        key,
        /** Keep receipt transaction IDs out of the draft metadata cache. */
        (draft) =>
          draft && {
            ...draft,
            status: receipt.status,
            batch: receipt.batch,
            postedAt: receipt.postedAt,
            postedCount: receipt.postedCount,
          },
      );
      client.removeQueries({ queryKey: [...key, 'rows'] });
      client.removeQueries({ queryKey: [...key, 'document'] });
      void client.invalidateQueries({ queryKey: listKey });
      invalidateBankingQueries(client);
    },
  });
}
