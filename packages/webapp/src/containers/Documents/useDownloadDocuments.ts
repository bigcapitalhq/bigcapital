import { fetchAttachmentBlob } from '@bigcapital/sdk-ts';
import { Intent } from '@blueprintjs/core';
import { useMutation } from '@tanstack/react-query';
import intl from 'react-intl-universal';
import type { ApiFetcher, AttachmentDocument } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import { downloadFile } from '@/hooks/useDownloadFile';
import { useApiFetcher } from '@/hooks/useRequest';
import { useTrackInteraction } from '@/hooks/useTrackInteraction';

/**
 * Keep archive entries at the root and preserve files with duplicate names.
 */
function archiveName(original: string, used: Set<string>) {
  const name =
    original
      .replace(/[/\\:]/g, '_')
      .trim()
      .replace(/[. ]+$/, '') || 'document';
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = name.slice(stem.length);
  let candidate = name;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) {
    candidate = `${stem} (${n})${extension}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Fetch one file at a time as the ZIP writer consumes the selected documents.
 */
async function* archiveEntries(
  fetcher: ApiFetcher,
  files: AttachmentDocument[],
) {
  const used = new Set<string>();
  for (const file of files) {
    yield {
      name: archiveName(file.originName, used),
      input: await fetchAttachmentBlob(fetcher, file.key),
      lastModified: new Date(file.createdAt),
    };
  }
}

/**
 * Save a single original file or one ZIP containing the complete selection.
 */
export function useDownloadDocuments() {
  const track = useTrackInteraction();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useMutation({
    retry: false,
    /**
     * Only start a browser download after every selected file has been read.
     */
    async mutationFn(files: AttachmentDocument[]) {
      if (files.length === 1) {
        const [file] = files;
        const blob = await fetchAttachmentBlob(fetcher, file.key);
        downloadFile(blob, file.originName);
        track('Document downloaded');
        return;
      }
      const { downloadZip } = await import('client-zip');
      const zip = await downloadZip(archiveEntries(fetcher, files)).blob();
      downloadFile(zip, 'documents.zip', 'application/zip');
      track('Documents bulk downloaded', { count: files.length });
    },
    /**
     * Preserve the selection for retry if the download fails.
     */
    onError() {
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('documents.download_error'),
      });
    },
  });
}
