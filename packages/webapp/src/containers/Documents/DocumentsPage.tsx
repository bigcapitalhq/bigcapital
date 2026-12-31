import {
  Button,
  Classes,
  Intent,
  NavbarGroup,
  Spinner,
  Text,
} from '@blueprintjs/core';
import {
  ArrowUpFromTrayIcon,
  CloudArrowUpIcon,
  FileIcon,
  ImageIcon,
} from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import { useMeasure } from 'react-use';
import { documentCategory } from './documentDetails';
import { DocumentPreview } from './DocumentPreview';
import styles from './Documents.module.scss';
import { DocumentsBulkActions } from './DocumentsBulkActions';
import { DocumentInbox } from './inbox/DocumentInbox';
import { useDocumentUploads } from './useDocumentUploads';
import type { TableQuery } from '@/store/store.types';
import type { AttachmentDocument } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import {
  DashboardActionsBar,
  DashboardPageContent,
  EmptyStatus,
} from '@/components';
import { getDashboardTableProps } from '@/components/Datatable/blueprintTable';
import { createDashboardListTable } from '@/components/Datatable/DashboardListTable';
import { AbilitySubject, AttachmentAction } from '@/constants/abilityOption';
import { TABLES } from '@/constants/tables';
import { TransactionDetailDrawers } from '@/containers/FinancialStatements/TransactionDetailDrawers';
import { useAbilityContext, useDateInputFormatter } from '@/hooks';
import { useAttachments } from '@/hooks/query/attachments';
import {
  useAuthOrganizationId,
  useAuthUserId,
} from '@/hooks/state/authentication';

const column = createColumnHelper<BP_TableFeatures, AttachmentDocument>();
const DocumentsTable = createDashboardListTable<
  AttachmentDocument,
  { onViewDetails: (file: AttachmentDocument) => void }
>({
  tableName: TABLES.DOCUMENTS,
  rowName: 'document',
  identifierColumn: 'originName',
});

/**
 * Use the workspace date format and keep filenames keyboard accessible.
 */
function useDocumentColumns(width: number) {
  const { formatDate } = useDateInputFormatter();
  const dateWidth = Math.max(150, Math.floor(width * 0.2));
  const categoryWidth = Math.max(210, Math.floor(width * 0.3));
  const nameWidth = Math.max(
    240,
    Math.floor(width) - dateWidth - categoryWidth,
  );
  return useMemo(
    /**
     * Keep columns stable while uploads and preview requests are in flight.
     */
    () =>
      column.columns([
        column.accessor('createdAt', {
          header: intl.get('documents.upload_date'),
          size: dateWidth,
          enableSorting: false,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
          /**
           * Show the upload day in the local date format.
           */
          cell: ({ getValue }) => formatDate(getValue()),
        }),
        column.accessor('originName', {
          header: intl.get('name'),
          size: nameWidth,
          enableSorting: false,
          /**
           * Delegate mouse and keyboard activation to the table's cell handler.
           */
          cell: ({ getValue, row }) => (
            <button
              type="button"
              className={styles.filename}
              title={getValue()}
            >
              {row.original.mimeType.startsWith('image/') ? (
                <ImageIcon />
              ) : (
                <FileIcon />
              )}
              <Text ellipsize dir="auto">
                {getValue()}
              </Text>
            </button>
          ),
        }),
        column.accessor(documentCategory, {
          id: 'category',
          header: intl.get('documents.category'),
          size: categoryWidth,
          enableSorting: false,
        }),
      ]),
    [formatDate, dateWidth, nameWidth, categoryWidth],
  );
}

/**
 * Keep file selections and previews local to the active workspace.
 */
export default function DocumentsPage() {
  const workspace = useAuthOrganizationId();
  const user = useAuthUserId();
  return <DocumentsList key={workspace + '-' + user} />;
}

/**
 * Show the workspace's uploads and open a file from any data cell.
 */
function DocumentsList() {
  const ability = useAbilityContext();
  const canUpload = ability.can(
    AttachmentAction.Create,
    AbilitySubject.Attachment,
  );
  const canDelete = ability.can(
    AttachmentAction.Delete,
    AbilitySubject.Attachment,
  );
  const [measureTable, { width }] = useMeasure<HTMLDivElement>();
  // Reserve the dashboard table's one-pixel border on each side and its checkbox column.
  const checkboxWidth = getDashboardTableProps(true).rowSelectionColumnWidth;
  const columns = useDocumentColumns(width - 2 - checkboxWidth);
  const [query, setQuery] = useState<Partial<TableQuery>>({});
  const [selected, setSelected] = useState<AttachmentDocument>();
  const [checked, setChecked] = useState(new Map<number, AttachmentDocument>());
  const { pageIndex = 0, pageSize = 20 } = query;
  const { data, isLoading, isFetching, isError, refetch } = useAttachments(
    pageIndex + 1,
    pageSize,
  );
  const selectedIds: number[] = [];
  for (const file of data?.documents ?? []) {
    if (checked.has(file.id)) selectedIds.push(file.id);
  }

  /**
   * Toggle only this page's checkboxes and retain the original keys for other pages.
   */
  function setSelectedIds(ids: number[]) {
    const next = new Map(checked);
    const selected = new Set(ids);
    for (const file of data?.documents ?? []) {
      if (selected.has(file.id)) next.set(file.id, file);
      else next.delete(file.id);
    }
    setChecked(next);
  }

  /**
   * Deselect all documents, including any checked on other pages.
   */
  function clearSelection() {
    setChecked(new Map());
  }

  /**
   * Leave failed files checked for retry and return to a populated page when needed.
   */
  function handleDeleted(deleted: Set<string>) {
    const remaining = new Map(checked);
    for (const [id, file] of checked) {
      if (deleted.has(file.key)) remaining.delete(id);
    }
    setChecked(remaining);
    if (data) {
      const lastPage = Math.max(
        0,
        Math.ceil((data.total - deleted.size) / pageSize) - 1,
      );
      if (pageIndex > lastPage) setQuery({ ...query, pageIndex: lastPage });
    }
  }

  /**
   * Show new documents at the top without changing the preferred page size.
   */
  function showNewest() {
    setQuery(
      /**
       * Retain the current pagination settings.
       */
      (current) => ({ ...current, pageIndex: 0 }),
    );
  }

  const { getRootProps, getInputProps, isDragActive, open, uploading } =
    useDocumentUploads(canUpload, showNewest);

  /**
   * Release the selected document and its preview.
   */
  function closePreview() {
    setSelected(undefined);
  }

  /**
   * Retry the document list without navigating away.
   */
  function retry() {
    void refetch();
  }

  return (
    <>
      {checked.size > 0 ? (
        <DocumentsBulkActions
          files={[...checked.values()]}
          canDelete={canDelete}
          onClear={clearSelection}
          onDeleted={handleDeleted}
        />
      ) : (
        canUpload && (
          <DashboardActionsBar>
            <NavbarGroup>
              <Button
                minimal
                icon={<ArrowUpFromTrayIcon />}
                onClick={open}
                text={intl.get('documents.upload')}
              />
              {ability.can(
                AttachmentAction.View,
                AbilitySubject.Attachment,
              ) && <DocumentInbox onFiled={showNewest} />}
              {uploading && (
                <span className={styles.uploadStatus} role="status">
                  <Spinner size={14} />
                  {intl.get('documents.uploading')}
                </span>
              )}
            </NavbarGroup>
          </DashboardActionsBar>
        )
      )}
      <DashboardPageContent>
        <div
          {...getRootProps({
            className: styles.dropzone,
            'data-testId': 'documents-dropzone',
          })}
        >
          {canUpload && (
            <input
              {...getInputProps({ 'aria-label': intl.get('documents.upload') })}
            />
          )}
          <div ref={measureTable} className={styles.table}>
            <DocumentsTable
              columns={columns}
              data={data?.documents}
              total={data?.total}
              loading={isLoading}
              fetching={isFetching}
              compact
              query={query}
              setQuery={setQuery}
              selectedIds={selectedIds}
              setSelectedIds={setSelectedIds}
              actions={{ onViewDetails: setSelected }}
              emptyState={
                isError ? (
                  <EmptyStatus
                    title={intl.get('documents.list_error')}
                    action={
                      <Button onClick={retry} text={intl.get('report.retry')} />
                    }
                  />
                ) : canUpload ? (
                  <EmptyStatus
                    title={intl.get('documents.drop')}
                    action={
                      <Button
                        intent={Intent.PRIMARY}
                        onClick={open}
                        text={intl.get('documents.choose')}
                      />
                    }
                  />
                ) : (
                  <EmptyStatus title={intl.get('documents.empty')} />
                )
              }
            />
          </div>
          {isDragActive && (
            <div className={styles.dragOverlay}>
              <CloudArrowUpIcon size={36} />
              {intl.get('documents.drop')}
            </div>
          )}
        </div>
      </DashboardPageContent>
      <TransactionDetailDrawers />
      {selected && (
        <DocumentPreview
          key={selected.key}
          file={selected}
          onClose={closePreview}
        />
      )}
    </>
  );
}
