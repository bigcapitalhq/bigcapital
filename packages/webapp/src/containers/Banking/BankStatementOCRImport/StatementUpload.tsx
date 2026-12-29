import { Button, Callout, Classes, Intent } from '@blueprintjs/core';
import { ArrowRightIcon, FileLinesIcon, XIcon } from '@blueprintjs/icons/next';
import { Form, Formik, useField } from 'formik';
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  errorMessage,
  errorStatus,
  t,
  type StatementAccount,
} from './statement';
import styles from './Statement.module.scss';
import { StatementStage } from './StatementStage';
import type { BankStatementDraftDto } from '@bigcapital/sdk-ts';
import { DrawerBody } from '@/components';
import {
  useStatementDrafts,
  useUploadStatement,
} from '@/hooks/query/banking/statement-imports';

const fileTypes = ['application/pdf', 'image/png', 'image/jpeg'];

interface UploadValues {
  file: File | null;
}

interface UploadProps {
  account: StatementAccount;
  onOpen: (draft: BankStatementDraftDto) => void;
  onCancel: () => void;
}

/** Keep the original on the device until the user explicitly requests a scan. */
export function StatementUpload({ account, onOpen, onCancel }: UploadProps) {
  const upload = useUploadStatement(account.id);

  /** Move to the private draft as soon as the server accepts the upload. */
  function submit({ file }: UploadValues) {
    if (file) upload.mutate(file, { onSuccess: onOpen });
  }
  return (
    <Formik<UploadValues> initialValues={{ file: null }} onSubmit={submit}>
      <Form className={styles.uploadForm}>
        <DrawerBody className={styles.body}>
          <StatementStage account={account} step="upload">
            <div className={styles.uploadFields}>
              <StatementFile
                disabled={upload.isPending}
                onChange={upload.reset}
              />
              <p>{t('consent')}</p>
              {upload.error && (
                <Callout role="alert" intent={Intent.DANGER}>
                  {errorMessage(
                    upload.error,
                    errorStatus(upload.error) === 400
                      ? 'invalid_document'
                      : 'problem',
                  )}
                </Callout>
              )}
            </div>
            <StatementHistory
              account={account}
              onOpen={onOpen}
              disabled={upload.isPending}
            />
          </StatementStage>
        </DrawerBody>
        <footer className={Classes.DRAWER_FOOTER}>
          <Button type="button" onClick={onCancel} disabled={upload.isPending}>
            {t('cancel')}
          </Button>
          <ScanButton pending={upload.isPending} />
        </footer>
      </Form>
    </Formik>
  );
}

/** Disable the scan action until a valid file is attached. */
function ScanButton({ pending }: { pending: boolean }) {
  const [{ value }] = useField<File | null>('file');
  return (
    <Button
      intent={Intent.PRIMARY}
      type="submit"
      endIcon={<ArrowRightIcon />}
      disabled={!value || pending}
    >
      {t(pending ? 'uploading' : 'start')}
    </Button>
  );
}

/** Bind the picker and drop target to the same single-file field. */
function StatementFile({
  disabled,
  onChange,
}: {
  disabled: boolean;
  onChange: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [{ value: file }, { error }, { setValue, setError }] =
    useField<File | null>('file');

  /** Reject empty, unsupported and oversized files before sending any data. */
  function choose(files: FileList) {
    if (disabled || !files.length) return;
    onChange();
    const candidate = files[0];
    const invalid =
      files.length !== 1 ||
      !candidate.size ||
      !fileTypes.includes(candidate.type);
    // The API permits at most 100 MiB and applies the deployment's lower configured limit.
    const tooLarge = candidate.size > 100 * 1024 * 1024;
    void setValue(invalid || tooLarge ? null : candidate, false);
    setError(invalid ? t('invalid_file') : tooLarge ? t('large') : undefined);
  }
  /** Support selecting the same file again after removing it. */
  function select(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) choose(event.target.files);
    event.target.value = '';
  }
  /** Open the browser picker via a keyboard-accessible button. */
  function browse() {
    input.current?.click();
  }
  /** Remove the local selection and any previous upload failure. */
  function remove() {
    onChange();
    void setValue(null, false);
  }
  /** Highlight the target and prevent the browser from opening a dropped document. */
  function dragOver(event: DragEvent) {
    event.preventDefault();
    setDragging(!disabled);
  }
  /** Restore the idle appearance after dragging away. */
  function dragLeave() {
    setDragging(false);
  }
  /** Route a drop through the same validation as a file selection. */
  function drop(event: DragEvent) {
    event.preventDefault();
    dragLeave();
    choose(event.dataTransfer.files);
  }

  return (
    <>
      <input
        ref={input}
        hidden
        type="file"
        name="file"
        data-testId="statement-file"
        accept={fileTypes.join(',')}
        onChange={select}
        disabled={disabled}
      />
      <div
        className={styles.drop}
        data-dragging={dragging}
        onDragOver={dragOver}
        onDragLeave={dragLeave}
        onDrop={drop}
      >
        {file && <FileLinesIcon size={36} />}
        <strong className={file ? styles.fileName : undefined}>
          {file ? file.name : t('drop')}
        </strong>
        <span>
          {file
            ? t('file_size', { size: Math.ceil(file.size / 1024) })
            : t('formats')}
        </span>
        <div className={styles.buttons}>
          <Button type="button" disabled={disabled} onClick={browse}>
            {t(file ? 'replace' : 'browse')}
          </Button>
          {file && (
            <Button
              type="button"
              minimal
              disabled={disabled}
              icon={<XIcon />}
              onClick={remove}
              aria-label={t('remove')}
            />
          )}
        </div>
      </div>
      {error && (
        <Callout role="alert" intent={Intent.DANGER}>
          {error}
        </Callout>
      )}
    </>
  );
}

/** List the uploader's live drafts with their expiry dates and scan states. */
function StatementHistory({
  account,
  onOpen,
  disabled,
}: Pick<UploadProps, 'account' | 'onOpen'> & { disabled: boolean }) {
  const history = useStatementDrafts(account.id);
  const drafts = history.data?.pages.flat() ?? [];
  if (!drafts.length && !history.error) return null;

  /** Request older drafts from the current cursor. */
  function loadMore() {
    void history.fetchNextPage();
  }
  /** Retry the private draft list without starting a scan. */
  function reload() {
    void history.refetch();
  }
  return (
    <section className={styles.history}>
      <h3>{t('history')}</h3>
      {drafts.map(
        /** Open the exact saved draft without uploading another copy. */
        (draft) => {
          /** Resume this statement at its current stage. */
          function resume() {
            onOpen(draft);
          }
          return (
            <div key={draft.id} className={styles.historyRow}>
              <FileLinesIcon size={20} />
              <div>
                <strong className={styles.fileName}>{draft.fileName}</strong>
                <span>
                  {t('expires', {
                    date: Date.parse(draft.expiresAt),
                  })}
                </span>
              </div>
              <span className={styles.badge}>
                {t(draft.status === 'uploaded' ? 'queued' : draft.status)}
              </span>
              <Button disabled={disabled} onClick={resume} small>
                {t(draft.status === 'posted' ? 'review' : 'resume')}
              </Button>
            </div>
          );
        },
      )}
      {history.error && (
        <Callout intent={Intent.WARNING}>
          {errorMessage(history.error)}{' '}
          <Button minimal small onClick={reload}>
            {t('retry')}
          </Button>
        </Callout>
      )}
      {history.hasNextPage && (
        <Button minimal onClick={loadMore} loading={history.isFetchingNextPage}>
          {t('more')}
        </Button>
      )}
    </section>
  );
}
