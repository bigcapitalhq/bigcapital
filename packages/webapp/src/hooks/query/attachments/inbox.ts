import {
  applyInboxSelection,
  createInboxAddress,
  fetchAttachmentBlob,
  fetchDocumentInbox,
  fetchReceivedFile,
  fetchReceivedMessages,
  requestInboxVerification,
  retryReceivedFile,
  updateInboxAddress,
  updateInboxSettings,
  verifyDocumentInbox,
  type InboxSettingsAction,
  type ReceivedFileDto,
  type ReceivedMessagesQuery,
} from '@bigcapital/sdk-ts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import {
  useAuthOrganizationId,
  useAuthUserId,
} from '../../state/authentication';
import { useApiFetcher } from '../../useRequest';
import { attachmentsKeys } from './query-keys';

type InboxChange =
  | { action: 'create' | 'verification' | InboxSettingsAction }
  | { action: 'rename'; prefix: string }
  | { action: 'verify'; code: string }
  | { action: 'retry'; id: number }
  | { action: 'submit' | 'discard'; fileIds: number[] };

/** Scope all private results, including preview bytes, to the active membership. */
function useInboxScope() {
  const organizationId = useAuthOrganizationId();
  const userId = useAuthUserId();
  const fetcher = useApiFetcher({
    enableCamelCaseTransform: true,
    suppressServerErrorToast: true,
  });
  return {
    fetcher,
    organizationId,
    userId,
    key: ['DOCUMENT_INBOX', organizationId, userId] as const,
  };
}

/** Refresh the toolbar badge and update visible lists when a background job finishes. */
export function useDocumentInbox(open: boolean) {
  const { fetcher, key, organizationId, userId } = useInboxScope();
  const client = useQueryClient();
  const summary = useQuery({
    queryKey: [...key, 'summary'],
    /** Avoid retaining an address or counts after a session change. */
    queryFn: ({ signal }) => fetchDocumentInbox(fetcher, signal),
    enabled: Boolean(organizationId && userId),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    /** Poll faster while the worker is actively scanning incoming documents. */
    refetchInterval: (query) => {
      const inbox = query.state.data;
      if (!inbox?.address) return false;
      if (inbox.processingCount) return 3000;
      return open ? 10000 : 30000;
    },
  });
  const { latestDocumentId, latestMessageId, pendingCount, processingCount } =
    summary.data ?? {};
  const previous = useRef<number>();
  useEffect(
    /** Pick up automatically filed documents without moving the user to a different page. */
    () => {
      if (latestDocumentId && latestDocumentId !== previous.current) {
        void client.invalidateQueries({
          queryKey: attachmentsKeys.lists(organizationId),
        });
      }
      previous.current = latestDocumentId;
    },
    [client, latestDocumentId, organizationId],
  );
  useEffect(
    /** Reconcile message rows when receipt or file counts change between polls. */
    () => {
      if (open)
        void client.invalidateQueries({
          queryKey: ['DOCUMENT_INBOX', organizationId, userId, 'messages'],
        });
    },
    [
      open,
      client,
      organizationId,
      userId,
      latestMessageId,
      pendingCount,
      processingCount,
      latestDocumentId,
    ],
  );
  return summary;
}

/** Retrieve one page of message groups only while the review dialog is mounted. */
export function useReceivedMessages(query: ReceivedMessagesQuery) {
  const { fetcher, key } = useInboxScope();
  return useQuery({
    queryKey: [...key, 'messages', query],
    /** Cancel a prior filter or page request when changing views. */
    queryFn: ({ signal }) => fetchReceivedMessages(fetcher, query, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  });
}

/** Read the private copy until filing, then open the actual shared document. */
export function useReceivedPreview(file: ReceivedFileDto) {
  const { fetcher, key } = useInboxScope();
  return useQuery({
    queryKey: [...key, 'preview', file.id, file.documentKey],
    /** Abort the previous download immediately when a different file is selected. */
    queryFn: ({ signal }) =>
      file.documentKey
        ? fetchAttachmentBlob(fetcher, file.documentKey, signal)
        : fetchReceivedFile(fetcher, file.id, signal),
    enabled: file.status === 'pending' || Boolean(file.documentKey),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
}

/** Refresh this member's inbox after a change and invalidate shared lists upon submission. */
export function useInboxChange() {
  const { fetcher, key, organizationId } = useInboxScope();
  const client = useQueryClient();
  return useMutation({
    gcTime: 0,
    /** Call the typed endpoint for the requested user action. */
    mutationFn: async (change: InboxChange) => {
      switch (change.action) {
        case 'create':
          return createInboxAddress(fetcher);
        case 'rename':
          return updateInboxAddress(fetcher, change.prefix);
        case 'verification':
          return requestInboxVerification(fetcher);
        case 'verify':
          return verifyDocumentInbox(fetcher, change.code);
        case 'retry':
          return retryReceivedFile(fetcher, change.id);
        case 'submit':
        case 'discard':
          return applyInboxSelection(fetcher, change.action, change.fileIds);
        default:
          return updateInboxSettings(fetcher, change.action);
      }
    },
    /** Keep cached document metadata and receipt statuses consistent after successful mutations. */
    onSuccess: async (_result, change) => {
      if (change.action === 'verification') return;
      await Promise.all([
        client.invalidateQueries({ queryKey: [...key, 'summary'] }),
        client.invalidateQueries({ queryKey: [...key, 'messages'] }),
        change.action === 'submit' &&
          client.invalidateQueries({
            queryKey: attachmentsKeys.lists(organizationId),
          }),
      ]);
    },
  });
}
