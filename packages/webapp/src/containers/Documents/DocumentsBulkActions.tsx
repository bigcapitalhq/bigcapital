import {
  Alert,
  Button,
  Intent,
  NavbarDivider,
  NavbarGroup,
} from '@blueprintjs/core';
import { ArrowDownToTrayIcon, TrashIcon, XIcon } from '@blueprintjs/icons/next';
import { useState } from 'react';
import intl from 'react-intl-universal';
import styles from './Documents.module.scss';
import { useDownloadDocuments } from './useDownloadDocuments';
import type { AttachmentDocument } from '@bigcapital/sdk-ts';
import { AppToaster, DashboardActionsBar } from '@/components';
import { useBulkDeleteAttachments } from '@/hooks/query/attachments';

interface DocumentsBulkActionsProps {
  files: AttachmentDocument[];
  canDelete: boolean;
  onClear: () => void;
  onDeleted: (deleted: Set<string>) => void;
}

/**
 * Show actions for the checked documents, including selections from other pages.
 */
export function DocumentsBulkActions({
  files,
  canDelete,
  onClear,
  onDeleted,
}: DocumentsBulkActionsProps) {
  const [targets, setTargets] = useState<AttachmentDocument[]>([]);
  const { mutateAsync: remove, isPending } = useBulkDeleteAttachments();
  const { mutate: download, isPending: downloading } = useDownloadDocuments();

  /**
   * Download the current selection, including files checked on other pages.
   */
  function downloadSelection() {
    download(files);
  }

  /**
   * Freeze the exact files shown for confirmation before sending any requests.
   */
  function requestDelete() {
    setTargets(files);
  }

  /**
   * Dismiss the confirmation without changing any checked rows.
   */
  function cancelDelete() {
    setTargets([]);
  }

  /**
   * Remove only the confirmed files and report any that still need attention.
   */
  async function confirmDelete() {
    if (!canDelete || isPending || !targets.length) return;
    const deleted = await remove(
      targets.map(
        /**
         * Identify each file by its storage key, even when filenames coincide.
         */
        (file) => file.key,
      ),
    );
    const count = targets.length;
    const success = deleted.size === count;
    AppToaster.show({
      intent: success ? Intent.SUCCESS : Intent.DANGER,
      message: success
        ? intl.get('documents.deleted', { count })
        : deleted.size
          ? intl.get('documents.partial_delete', {
              count,
              deleted: deleted.size,
            })
          : intl.get('documents.delete_error', { count }),
    });
    setTargets([]);
    onDeleted(deleted);
  }

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <span role="status">
          {intl.get('documents.selected', { count: files.length })}
        </span>
        <Button
          minimal
          icon={<XIcon />}
          aria-label={intl.get('documents.clear_selection')}
          onClick={onClear}
          disabled={isPending || downloading}
        />
        <NavbarDivider />
        <Button
          minimal
          icon={<ArrowDownToTrayIcon />}
          text={intl.get('pdf_preview.download.button')}
          onClick={downloadSelection}
          loading={downloading}
          disabled={isPending}
        />
        {canDelete && (
          <Button
            minimal
            intent={Intent.DANGER}
            icon={<TrashIcon />}
            text={intl.get('delete')}
            onClick={requestDelete}
            disabled={isPending || downloading}
          />
        )}
      </NavbarGroup>
      <Alert
        isOpen={canDelete && targets.length > 0}
        intent={Intent.DANGER}
        icon={<TrashIcon />}
        loading={isPending}
        canEscapeKeyCancel={!isPending}
        canOutsideClickCancel={!isPending}
        cancelButtonText={intl.get('cancel')}
        confirmButtonText={intl.get('delete')}
        onCancel={cancelDelete}
        onConfirm={confirmDelete}
      >
        <strong>
          {intl.get('documents.confirm_delete', { count: targets.length })}
        </strong>
        <ul className={styles.deleteList}>
          {targets.map(
            /**
             * List every confirmed filename, including files selected on other pages.
             */
            (file) => (
              <li key={file.key}>
                <bdi>{file.originName}</bdi>
              </li>
            ),
          )}
        </ul>
        {intl.get('documents.delete_warning')}
      </Alert>
    </DashboardActionsBar>
  );
}
