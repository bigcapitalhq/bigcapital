import { AnchorButton, Button, Spinner } from '@blueprintjs/core';
import {
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  SquareArrowUpRightIcon,
  XIcon,
} from '@blueprintjs/icons/next';
import { useEffect, useState } from 'react';
import { t } from './statement';
import styles from './StatementDocument.module.scss';
import type { BankStatementDraftDto } from '@bigcapital/sdk-ts';
import { MIME_TYPES } from '@/components/Dropzone/mine-types';
import { useStatementDocument } from '@/hooks/query/banking/statement-imports';

interface StatementDocumentProps {
  draft: BankStatementDraftDto;
  pageNumber: number | null;
  onClose: () => void;
}

/** Shows the private original beside the review rows and follows PDF page citations. */
export function StatementDocument({
  draft,
  pageNumber,
  onClose,
}: StatementDocumentProps) {
  const { data, isError, isFetching, refetch } = useStatementDocument(
    draft.accountId,
    draft.id,
  );
  const [source, setSource] = useState<{ blob: Blob; url: string }>();
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = source && source.blob === data ? source.url : undefined;
  const isPdf = data?.type === MIME_TYPES.pdf;
  const page = pageNumber ?? 1;
  const openLabel = t('open_original');
  const closeLabel = t('close_document');
  const zoomLabel = t(zoomed ? 'fit_image' : 'zoom_in');

  useEffect(
    /** Keep one object URL for the current file across row selections. */
    () => {
      setZoomed(false);
      setFailed(false);
      if (!data) {
        setSource(undefined);
        return;
      }
      const url = URL.createObjectURL(data);
      setSource({ blob: data, url });
      /** Release the private file when the viewer closes or the draft changes. */
      return () => URL.revokeObjectURL(url);
    },
    [data],
  );

  /** Switch between a full-page view and a scrollable enlarged image. */
  function toggleZoom() {
    setZoomed(!zoomed);
  }

  /** Offer a fresh download if the browser cannot decode the statement. */
  function markFailed() {
    setFailed(true);
  }

  /** Retry the authenticated document download without rescanning the statement. */
  function retry() {
    void refetch();
  }

  /** Preserve the toolbar while the selected statement loads or needs another attempt. */
  function preview() {
    if (isError || failed) {
      return (
        <div className={styles.message} role="alert">
          {t('problem')}
          <Button type="button" loading={isFetching} onClick={retry}>
            {t('retry')}
          </Button>
        </div>
      );
    }
    if (!url) {
      return (
        <div className={styles.message} role="status">
          <Spinner size={28} />
          {t('loading_document')}
        </div>
      );
    }
    if (!isPdf) {
      return (
        <img
          className={zoomed ? styles.zoomed : styles.image}
          src={url}
          alt={draft.fileName}
          onError={markFailed}
        />
      );
    }
    if (navigator.pdfViewerEnabled === false) {
      return <div className={styles.message}>{t('pdf_fallback')}</div>;
    }
    return (
      <iframe
        key={page}
        className={styles.pdf}
        title={draft.fileName}
        src={url + '#page=' + page + '&navpanes=0&view=FitH'}
      />
    );
  }

  return (
    <aside className={styles.document} aria-label={draft.fileName}>
      <header className={styles.header}>
        <bdi className={styles.filename} title={draft.fileName}>
          {draft.fileName}
        </bdi>
        {url && !isPdf && !failed && (
          <Button
            type="button"
            minimal
            icon={
              zoomed ? (
                <MagnifyingGlassMinusIcon />
              ) : (
                <MagnifyingGlassPlusIcon />
              )
            }
            title={zoomLabel}
            aria-label={zoomLabel}
            onClick={toggleZoom}
          />
        )}
        {url && (
          <AnchorButton
            minimal
            icon={<SquareArrowUpRightIcon />}
            title={openLabel}
            aria-label={openLabel}
            href={isPdf ? url + '#page=' + page : url}
            target="_blank"
            rel="noopener noreferrer"
          />
        )}
        <Button
          type="button"
          minimal
          icon={<XIcon />}
          title={closeLabel}
          aria-label={closeLabel}
          onClick={onClose}
        />
      </header>
      <div className={styles.preview}>{preview()}</div>
    </aside>
  );
}
