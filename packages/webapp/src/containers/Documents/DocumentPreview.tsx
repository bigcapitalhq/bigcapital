import { Button, Classes, Dialog, Spinner } from '@blueprintjs/core';
import { ArrowDownToTrayIcon, FileIcon } from '@blueprintjs/icons/next';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { documentCategory } from './documentDetails';
import { DocumentLinks } from './DocumentLinks';
import styles from './Documents.module.scss';
import type { AttachmentDocument } from '@bigcapital/sdk-ts';
import { MIME_TYPES } from '@/components/Dropzone/mine-types';
import { useDateInputFormatter } from '@/hooks';
import { useAttachmentBlob } from '@/hooks/query/attachments';
import { downloadFile } from '@/hooks/useDownloadFile';
import {
  useInteractionView,
  useTrackInteraction,
} from '@/hooks/useTrackInteraction';
import { formatBytes } from '@/utils/format-bytes';

const TEXT_PREVIEW_BYTES = 64 * 1024;
const imageTypes = new Set<string>([
  MIME_TYPES.jpeg,
  MIME_TYPES.png,
  MIME_TYPES.webp,
  MIME_TYPES.gif,
  MIME_TYPES.avif,
]);

interface DocumentPreviewProps {
  file: AttachmentDocument;
  onClose: () => void;
}

/**
 * Embed recognized PDFs and raster images or show a bounded, escaped text preview.
 */
function FilePreview({ blob, file }: { blob: Blob; file: AttachmentDocument }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const isPdf =
    blob.type === MIME_TYPES.pdf && navigator.pdfViewerEnabled !== false;
  const isImage = imageTypes.has(blob.type);
  const isText = ['text/plain', 'text/csv'].includes(file.mimeType);
  const [text, setText] = useState<string>();
  useInteractionView(
    'Document previewed',
    !failed && (loaded || text !== undefined),
  );

  /** Count a preview only after the browser has displayed a supported document. */
  function markLoaded() {
    setLoaded(true);
  }

  useEffect(
    /**
     * Keep the preview URL alive only while this file is visible.
     */
    () => {
      if (isPdf || isImage) {
        const source = URL.createObjectURL(blob);
        setUrl(source);
        /**
         * Release the browser's reference to the original bytes.
         */
        return () => URL.revokeObjectURL(source);
      }
      if (isText) {
        // Bound the preview size and render text as escaped content.
        void blob.slice(0, TEXT_PREVIEW_BYTES).text().then(setText, markFailed);
      }
    },
    [blob, isImage, isPdf, isText],
  );

  /**
   * Keep details and download available when a browser cannot decode the file.
   */
  function markFailed() {
    setFailed(true);
  }

  if (failed || (!isPdf && !isImage && !isText)) {
    return (
      <div className={styles.message}>
        <FileIcon size={32} />
        {intl.get('documents.no_preview')}
      </div>
    );
  }
  if (text !== undefined) {
    return (
      <div className={styles.textPreview}>
        {blob.size > TEXT_PREVIEW_BYTES && (
          <div role="note">{intl.get('documents.partial_preview')}</div>
        )}
        <pre dir="auto">{text}</pre>
      </div>
    );
  }
  if (!url) return <Spinner size={32} />;
  if (isPdf)
    return (
      <iframe
        onLoad={markLoaded}
        title={file.originName}
        src={url + '#navpanes=0&view=FitH'}
      />
    );
  return (
    <img
      onLoad={markLoaded}
      alt={file.originName}
      src={url}
      onError={markFailed}
    />
  );
}

/**
 * Display the selected file alongside its stored metadata and download action.
 */
export function DocumentPreview({ file, onClose }: DocumentPreviewProps) {
  const { data, isError, refetch } = useAttachmentBlob(file.key);
  const { formatDate } = useDateInputFormatter();
  const track = useTrackInteraction();

  /**
   * Reload the selected file without closing the preview.
   */
  function retry() {
    void refetch();
  }

  /**
   * Save the authenticated response using its original filename.
   */
  function download() {
    if (!data) return;
    downloadFile(data, file.originName);
    track('Document downloaded');
  }

  return (
    <Dialog
      isOpen
      title={intl.get('documents.preview')}
      onClose={onClose}
      className={styles.dialog}
    >
      <div className={styles.content}>
        <div className={styles.preview}>
          {isError ? (
            <div className={styles.message} role="alert">
              {intl.get('documents.preview_error')}
              <Button text={intl.get('report.retry')} onClick={retry} />
            </div>
          ) : data ? (
            <FilePreview blob={data} file={file} />
          ) : (
            <Spinner size={32} />
          )}
        </div>
        <aside className={styles.details}>
          <h3 className={Classes.HEADING}>{intl.get('documents.details')}</h3>
          <dl>
            <dt>{intl.get('name')}</dt>
            <dd>
              <bdi>{file.originName}</bdi>
            </dd>
            <dt>{intl.get('documents.upload_date')}</dt>
            <dd>{formatDate(file.createdAt)}</dd>
            <dt>{intl.get('documents.category')}</dt>
            <dd>{documentCategory(file)}</dd>
            <dt>{intl.get('documents.type')}</dt>
            <dd>
              <bdi>{file.mimeType}</bdi>
            </dd>
            <dt>{intl.get('documents.size')}</dt>
            <dd>
              <bdi>{formatBytes(file.size)}</bdi>
            </dd>
            {file.modelRefs.length > 0 && (
              <DocumentLinks fileKey={file.key} onClose={onClose} />
            )}
          </dl>
          <Button
            icon={<ArrowDownToTrayIcon />}
            text={intl.get('pdf_preview.download.button')}
            disabled={!data}
            onClick={download}
          />
        </aside>
      </div>
    </Dialog>
  );
}
