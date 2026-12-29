import {
  AnchorButton,
  Button,
  Classes,
  Dialog,
  Icon as BlueprintIcon,
  NonIdealState,
} from '@blueprintjs/core';
import clsx from 'classnames';
import * as FF from 'fp-ts/function';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import styles from './AttachmentsViewerDialog.module.scss';
import type { DialogBaseProps } from '@/components/DialogReduxConnect';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import withDialogRedux from '@/components/DialogReduxConnect';
import { ContentLoading } from '@/components/Loading';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { useAttachmentPresignedUrl } from '@/hooks/query/attachments';
import { formatBytes } from '@/utils/format-bytes';

export interface ViewerAttachment {
  key: string;
  originName?: string;
  mimeType?: string;
  size?: number;
}

export interface AttachmentsViewerDialogPayload {
  title?: string;
  attachments: ViewerAttachment[];
}

interface AttachmentsViewerDialogProps
  extends WithDialogActionsProps,
    DialogBaseProps {
  dialogName: string;
}

type PreviewKind = 'image' | 'pdf' | 'other';

function getPreviewKind(attachment: ViewerAttachment): PreviewKind {
  const mimeType = attachment.mimeType ?? '';
  const name = (attachment.originName ?? attachment.key).toLowerCase();

  if (mimeType.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/.test(name)) {
    return 'image';
  }
  if (mimeType === 'application/pdf' || name.endsWith('.pdf')) {
    return 'pdf';
  }
  return 'other';
}

function getFileIcon(kind: PreviewKind) {
  if (kind === 'image') return 'media';
  if (kind === 'pdf') return 'document';
  return 'paperclip';
}

interface AttachmentsViewerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  attachments: ViewerAttachment[];
  /** The attachment to open first, defaults to the first one. */
  initialKey?: string | null;
}

/**
 * Previews the given attachments, images inline and PDFs embedded.
 * Other file types can be opened in a new tab.
 */
export function AttachmentsViewer({
  isOpen,
  onClose,
  title,
  attachments,
  initialKey,
}: AttachmentsViewerProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Selects the initial attachment whenever the dialog opens with new files.
  useEffect(() => {
    if (isOpen) {
      setSelectedKey(initialKey ?? attachments[0]?.key ?? null);
    }
  }, [isOpen, attachments, initialKey]);

  const selected =
    attachments.find((attachment) => attachment.key === selectedKey) ?? null;
  const hasMultiple = attachments.length > 1;

  return (
    <Dialog
      title={title ?? intl.get('attachment')}
      isOpen={isOpen}
      onClose={onClose}
      className={styles.dialog}
    >
      <div className={clsx(Classes.DIALOG_BODY, styles.body)}>
        {hasMultiple && (
          <ul className={styles.list} role="listbox">
            {attachments.map((attachment) => {
              const kind = getPreviewKind(attachment);
              const isActive = attachment.key === selectedKey;
              return (
                <li key={attachment.key}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className={clsx(styles.listItem, {
                      [styles.listItemActive]: isActive,
                    })}
                    onClick={() => setSelectedKey(attachment.key)}
                  >
                    <BlueprintIcon icon={getFileIcon(kind)} size={14} />
                    <span className={styles.listItemText}>
                      <span className={styles.fileName}>
                        {attachment.originName ?? attachment.key}
                      </span>
                      {attachment.size ? (
                        <span className={styles.fileSize}>
                          {formatBytes(attachment.size)}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className={styles.preview}>
          {selected ? (
            <AttachmentPreview
              key={selected.key}
              attachment={selected}
              enabled={isOpen}
            />
          ) : (
            <NonIdealState icon="paperclip" title="No attachments" />
          )}
        </div>
      </div>

      <div className={Classes.DIALOG_FOOTER}>
        <div className={Classes.DIALOG_FOOTER_ACTIONS}>
          {selected && <OpenInNewTabButton attachment={selected} />}
          <Button onClick={onClose}>{intl.get('close')}</Button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * The attachments viewer opened through the dialogs store.
 */
function AttachmentsViewerDialogInner({
  dialogName,
  isOpen,
  payload,
  closeDialog,
}: AttachmentsViewerDialogProps) {
  const { title, attachments = [] } = (payload ??
    {}) as Partial<AttachmentsViewerDialogPayload>;

  return (
    <AttachmentsViewer
      isOpen={!!isOpen}
      onClose={() => closeDialog(dialogName)}
      title={title}
      attachments={attachments}
    />
  );
}

/**
 * Retrieves the url the attachment is rendered from.
 */
function useAttachmentPreviewUrl(attachment: ViewerAttachment, enabled = true) {
  // PDFs and images are rendered in place, other files are only downloaded.
  const { data, isStale, isError } = useAttachmentPresignedUrl(attachment.key, {
    enabled,
    inline: getPreviewKind(attachment) !== 'other',
  });
  // Keeps the first fresh url, the later ones would reload the document and lose
  // the reading position. A stale cached url may have expired, so it's skipped.
  const [url, setUrl] = useState<string>();
  const freshUrl = isStale ? undefined : data?.presignedUrl;

  useEffect(() => {
    if (freshUrl) setUrl((current) => current ?? freshUrl);
  }, [freshUrl]);

  return { url, latestUrl: data?.presignedUrl ?? url, isError };
}

/**
 * Small preview of the attachment's first page, opens the attachment on click.
 */
export function AttachmentThumbnail({
  attachment,
  onClick,
}: {
  attachment: ViewerAttachment;
  onClick: () => void;
}) {
  const kind = getPreviewKind(attachment);
  const { url } = useAttachmentPreviewUrl(attachment, kind !== 'other');
  const name = attachment.originName || attachment.key;

  return (
    <div className={styles.thumbnail}>
      {url && kind === 'image' ? (
        <img className={styles.thumbnailImage} src={url} alt="" />
      ) : url && kind === 'pdf' ? (
        <iframe
          className={styles.thumbnailFrame}
          src={`${url}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`}
          title={name}
          tabIndex={-1}
          aria-hidden
        />
      ) : (
        <BlueprintIcon icon={getFileIcon(kind)} size={16} />
      )}
      {/* Covers the PDF's frame, which would take the clicks otherwise. */}
      <button
        type="button"
        className={styles.thumbnailButton}
        title={name}
        aria-label={`Preview ${name}`}
        onClick={onClick}
      />
    </div>
  );
}

function AttachmentPreview({
  attachment,
  enabled,
}: {
  attachment: ViewerAttachment;
  enabled: boolean;
}) {
  const kind = getPreviewKind(attachment);
  const { url, latestUrl, isError } = useAttachmentPreviewUrl(
    attachment,
    enabled,
  );

  if (!url && !isError) {
    return <ContentLoading />;
  }
  if (!url) {
    return (
      <NonIdealState
        icon="error"
        title="Couldn't load the attachment"
        description="Try again, or open it in a new tab."
      />
    );
  }
  if (kind === 'image') {
    return (
      <img
        className={styles.image}
        src={url}
        alt={attachment.originName ?? ''}
      />
    );
  }
  if (kind === 'pdf') {
    return (
      <iframe
        className={styles.frame}
        src={url}
        title={attachment.originName ?? 'Attachment'}
      />
    );
  }
  return (
    <NonIdealState
      icon={getFileIcon(kind)}
      title={attachment.originName ?? attachment.key}
      description="This file type can't be previewed here."
      action={
        <AnchorButton
          href={latestUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open file
        </AnchorButton>
      }
    />
  );
}

function OpenInNewTabButton({ attachment }: { attachment: ViewerAttachment }) {
  // Shares the preview's url, so a PDF or image opens in the browser's viewer.
  const { data } = useAttachmentPresignedUrl(attachment.key, {
    inline: getPreviewKind(attachment) !== 'other',
  });
  return (
    <AnchorButton
      icon="share"
      href={data?.presignedUrl}
      target="_blank"
      rel="noopener noreferrer"
      disabled={!data?.presignedUrl}
    >
      Open in new tab
    </AnchorButton>
  );
}

export const AttachmentsViewerDialog = FF.pipe(
  AttachmentsViewerDialogInner,
  withDialogActions,
  withDialogRedux(),
);
