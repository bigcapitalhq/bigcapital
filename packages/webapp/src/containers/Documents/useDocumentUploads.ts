import { Intent } from '@blueprintjs/core';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, useDropzone } from 'react-dropzone-esm';
import intl from 'react-intl-universal';
import { AppToaster } from '@/components';
import {
  attachmentsKeys,
  useUploadAttachments,
} from '@/hooks/query/attachments';
import { useAuthOrganizationId } from '@/hooks/state/authentication';

const MAX_DOCUMENT_MB = 25;

/**
 * Upload each dropped file independently and refresh the list once per batch.
 */
export function useDocumentUploads(enabled: boolean, onUploaded: () => void) {
  const client = useQueryClient();
  const queryKey = attachmentsKeys.lists(useAuthOrganizationId());
  const mutationKey = [...queryKey, 'upload'];
  const uploading = useIsMutating({ mutationKey }) > 0;
  const { mutateAsync: upload } = useUploadAttachments({
    mutationKey,
    gcTime: 0,
    retry: false,
  });

  const dropzone = useDropzone({
    disabled: !enabled,
    noClick: true,
    noKeyboard: true,
    useFsAccessApi: false,
    minSize: 1,
    maxSize: MAX_DOCUMENT_MB * 1024 ** 2,
    /**
     * Name rejected files so a mixed drop can still upload its valid files.
     */
    onDropRejected(rejections) {
      for (const { file, errors } of rejections) {
        const key =
          errors[0].code === ErrorCode.FileTooLarge
            ? 'documents.too_large'
            : 'documents.empty_file';
        AppToaster.show({
          intent: Intent.DANGER,
          message: intl.get(key, { name: file.name, limit: MAX_DOCUMENT_MB }),
        });
      }
    },
    /**
     * Submit directly from either the table or the file picker.
     */
    async onDropAccepted(files) {
      const results = await Promise.allSettled(
        files.map(
          /**
           * Use the same multipart field as transaction attachments.
           */
          (file) => upload({ file }),
        ),
      );
      let uploaded = false;
      for (const [index, result] of results.entries()) {
        if (result.status === 'fulfilled') {
          uploaded = true;
        } else {
          AppToaster.show({
            intent: Intent.DANGER,
            message: intl.get('documents.upload_failed', {
              name: files[index].name,
            }),
          });
        }
      }
      if (uploaded) {
        await client.cancelQueries({ queryKey });
        onUploaded();
        await client.invalidateQueries({ queryKey });
      }
    },
  });

  return { ...dropzone, uploading };
}
