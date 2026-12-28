import {
  deleteAttachment,
  fetchAttachmentBlob,
  fetchAttachmentLinks,
  fetchAttachmentPresignedUrl,
  fetchAttachments,
  uploadAttachment,
} from '@bigcapital/sdk-ts';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';
import { chunk } from 'lodash';
import { useAuthOrganizationId } from '../../state/authentication';
import { useApiFetcher } from '../../useRequest';
import { attachmentsKeys } from './query-keys';
import type { AttachmentPresignedUrlResponse } from '@bigcapital/sdk-ts';

type UploadAttachmentResponse = Awaited<ReturnType<typeof uploadAttachment>>;

/**
 * Read a page of document metadata without downloading the underlying files.
 */
export function useAttachments(page: number, pageSize: number) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const lists = attachmentsKeys.lists(useAuthOrganizationId());
  return useQuery({
    queryKey: [...lists, page, pageSize],
    /**
     * Request the latest upload dates and linked record types.
     */
    queryFn: () => fetchAttachments(fetcher, { page, pageSize }),
    refetchOnMount: 'always',
    retry: false,
  });
}

/**
 * Cancel in-flight previews on close and release the file from memory.
 */
export function useAttachmentBlob(key: string) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    queryKey: attachmentsKeys.file(useAuthOrganizationId(), key),
    /**
     * Fetch the original file with the current workspace credentials.
     */
    queryFn: ({ signal }) => fetchAttachmentBlob(fetcher, key, signal),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
}

/**
 * Load only the linked transactions the current user can view while the preview is open.
 */
export function useAttachmentLinks(key: string) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    queryKey: attachmentsKeys.links(useAuthOrganizationId(), key),
    /**
     * Cancel the reference lookup when the user closes the preview.
     */
    queryFn: ({ signal }) => fetchAttachmentLinks(fetcher, key, signal),
    gcTime: 0,
    retry: false,
  });
}

function toFormData(values: FormData | Record<string, unknown>): FormData {
  if (values instanceof FormData) {
    return values;
  }
  const formData = new FormData();
  const record = values as Record<string, unknown>;
  if (record.file instanceof File) {
    formData.append('file', record.file);
  }
  return formData;
}

export function useUploadAttachments(
  props?: UseMutationOptions<
    UploadAttachmentResponse,
    Error,
    FormData | Record<string, unknown>
  >,
) {
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: (values) => uploadAttachment(fetcher, toFormData(values)),
  });
}

export function useDeleteAttachment(
  props?: UseMutationOptions<void, Error, string>,
) {
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: (key: string) => deleteAttachment(fetcher, key),
  });
}

/**
 * Delete each stored file independently, then refresh the list and affected transactions once.
 */
export function useBulkDeleteAttachments() {
  const fetcher = useApiFetcher();
  const client = useQueryClient();
  const queryKey = attachmentsKeys.lists(useAuthOrganizationId());
  return useMutation({
    retry: false,
    /**
     * Limit concurrent storage requests and record which deletes the server confirmed.
     */
    async mutationFn(keys: string[]) {
      const deleted = new Set<string>();
      for (const batch of chunk(keys, 5)) {
        const results = await Promise.allSettled(
          batch.map(
            /**
             * Use the complete tenant-prefixed key through the existing attachment endpoint.
             */
            (key) => deleteAttachment(fetcher, key),
          ),
        );
        for (const [index, result] of results.entries()) {
          if (result.status === 'fulfilled') deleted.add(batch[index]);
        }
      }
      return deleted;
    },
    /**
     * A linked transaction can still have the old attachment list in its detail cache.
     */
    async onSuccess(deleted) {
      await client.invalidateQueries({ queryKey });
      if (!deleted.size) return;
      await client.invalidateQueries({
        /**
         * Refresh only records that contain a successfully deleted attachment.
         */
        predicate({ state: { data } }) {
          if (!data || typeof data !== 'object' || !('attachments' in data)) {
            return false;
          }
          return (
            Array.isArray(data.attachments) &&
            data.attachments.some(
              /**
               * Match the document key across all linked record types.
               */
              (attachment) => deleted.has(attachment?.key),
            )
          );
        },
      });
    },
  });
}

export function useGetPresignedUrlAttachment(
  props?: UseMutationOptions<AttachmentPresignedUrlResponse, Error, string>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useMutation({
    ...props,
    mutationFn: (key: string) => fetchAttachmentPresignedUrl(fetcher, key),
  });
}
