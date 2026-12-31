import {
  Button,
  Checkbox,
  Classes,
  Intent,
  Spinner,
  Tag,
  Text,
} from '@blueprintjs/core';
import {
  ArrowDownToTrayIcon,
  FileIcon,
  ImageIcon,
} from '@blueprintjs/icons/next';
import intl from 'react-intl-universal';
import { FilePreview } from '../DocumentPreview';
import documentStyles from '../Documents.module.scss';
import styles from './DocumentInbox.module.scss';
import type { ReceivedFileDto, ReceivedMessageDto } from '@bigcapital/sdk-ts';
import { useDateInputFormatter } from '@/hooks';
import {
  useInboxChange,
  useReceivedPreview,
} from '@/hooks/query/attachments/inbox';
import { downloadFile } from '@/hooks/useDownloadFile';
import { formatBytes } from '@/utils/format-bytes';

/** Only clean pending files can be submitted, while failed items can also be discarded. */
export function selectable(file: ReceivedFileDto) {
  return file.status === 'pending' || file.status === 'failed';
}

/** Distinguish worker decisions from files the owner explicitly shared. */
function statusText(file: ReceivedFileDto) {
  return intl.get(
    file.automatic ? 'inbox.status.automatic' : 'inbox.status.' + file.status,
  );
}

/** Keep the preview target independent of which files the user has checked. */
export function ReceivedFileRow({
  file,
  active,
  checked,
  disabled,
  onFocus,
  onToggle,
}: {
  file: ReceivedFileDto;
  active: boolean;
  checked: boolean;
  disabled: boolean;
  onFocus: (id: number) => void;
  onToggle: (id: number) => void;
}) {
  /** Display the chosen file without adding it to a bulk action. */
  function focusFile() {
    onFocus(file.id);
  }

  /** Select a file and show what the user just selected. */
  function toggle() {
    if (!checked) focusFile();
    onToggle(file.id);
  }

  return (
    <div className={styles.row} data-active={active}>
      {selectable(file) ? (
        <Checkbox
          className={styles.check}
          checked={checked}
          disabled={disabled}
          onChange={toggle}
          aria-label={intl.get('inbox.select', { name: file.fileName })}
        />
      ) : (
        <span className={styles.check} />
      )}
      <button
        type="button"
        aria-pressed={active}
        className={styles.file}
        onClick={focusFile}
      >
        {file.mimeType.startsWith('image/') ? <ImageIcon /> : <FileIcon />}
        <span className={styles.name}>
          <Text ellipsize dir="auto" title={file.fileName}>
            {file.fileName}
          </Text>
          <small>
            {file.size != null && (
              <>
                <bdi dir="ltr">{formatBytes(file.size)}</bdi> ·{' '}
              </>
            )}
            {file.status === 'failed' || file.status === 'blocked'
              ? file.mimeType
              : statusText(file)}
          </small>
        </span>
        {file.status === 'processing' && <Spinner size={14} />}
        {file.reason && (
          <Tag
            minimal
            intent={
              file.status === 'blocked' || file.status === 'failed'
                ? Intent.DANGER
                : Intent.WARNING
            }
          >
            {intl.get(
              file.status === 'failed'
                ? 'inbox.status.failed'
                : file.status === 'blocked'
                  ? 'inbox.status.blocked'
                  : file.reason === 'duplicate'
                    ? 'inbox.duplicate'
                    : 'inbox.review',
            )}
          </Tag>
        )}
      </button>
    </div>
  );
}

/** Retry a failed scan independently of any other attachments in the email. */
function RetryFile({ id }: { id: number }) {
  const change = useInboxChange();

  /** Requeue the provider attachment and refresh the visible status. */
  function retry() {
    change.mutate({ action: 'retry', id });
  }

  return (
    <>
      <Button
        loading={change.isPending}
        onClick={retry}
        text={intl.get('report.retry')}
      />
      {change.isError && <span role="alert">{intl.get('inbox.error')}</span>}
    </>
  );
}

/** Show the authenticated bytes or the reason a file is still unavailable. */
export function ReceivedFilePreview({
  file,
  message,
}: {
  file: ReceivedFileDto;
  message: ReceivedMessageDto;
}) {
  const { data, isError, refetch } = useReceivedPreview(file);
  const { formatDate } = useDateInputFormatter();
  const readable = file.status === 'pending' || Boolean(file.documentKey);

  /** Repeat only this preview download. */
  function retry() {
    void refetch();
  }

  /** Save the authenticated copy under its sanitized filename. */
  function download() {
    if (data) downloadFile(data, file.fileName);
  }

  return (
    <section className={styles.viewer}>
      <div className={styles.fileInfo}>
        <div className={styles.name}>
          <Text
            ellipsize
            dir="auto"
            title={file.fileName}
            className={Classes.TEXT_LARGE}
          >
            {file.fileName}
          </Text>
          <small>
            {file.status === 'pending'
              ? intl.get('inbox.expires', {
                  date: formatDate(message.expiresAt),
                })
              : statusText(file)}
          </small>
        </div>
        {data && (
          <Button
            minimal
            icon={<ArrowDownToTrayIcon />}
            onClick={download}
            text={intl.get('pdf_preview.download.button')}
          />
        )}
      </div>
      {file.reason && readable && (
        <div className={styles.note}>
          {intl.get('inbox.reason.' + file.reason)}
        </div>
      )}
      <div className={documentStyles.preview}>
        {!readable ? (
          <div className={documentStyles.message}>
            {file.status === 'processing' ? (
              <Spinner size={28} />
            ) : (
              <FileIcon size={30} />
            )}
            {file.reason
              ? intl.get('inbox.reason.' + file.reason)
              : file.status === 'filed'
                ? intl.get('inbox.removed')
                : statusText(file)}
            {file.status === 'failed' && <RetryFile id={file.id} />}
          </div>
        ) : isError ? (
          <div className={documentStyles.message} role="alert">
            {intl.get('documents.preview_error')}
            <Button text={intl.get('report.retry')} onClick={retry} />
          </div>
        ) : data ? (
          <FilePreview
            blob={data}
            file={{ originName: file.fileName, mimeType: file.mimeType }}
          />
        ) : (
          <Spinner size={32} />
        )}
      </div>
    </section>
  );
}
