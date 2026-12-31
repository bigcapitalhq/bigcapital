import {
  Alert,
  Button,
  ButtonGroup,
  Intent,
  Spinner,
  Text,
} from '@blueprintjs/core';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  InboxIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import { useState } from 'react';
import intl from 'react-intl-universal';
import styles from './DocumentInbox.module.scss';
import {
  ReceivedFilePreview,
  ReceivedFileRow,
  selectable,
} from './ReceivedFile';
import type {
  DocumentInboxDto,
  ReceivedFileDto,
  ReceivedMessageDto,
} from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import { useDateInputFormatter } from '@/hooks';
import {
  useInboxChange,
  useReceivedMessages,
} from '@/hooks/query/attachments/inbox';

interface ReviewProps {
  inbox: DocumentInboxDto;
  workspace: string;
  onFiled: () => void;
}

/** Present an email's sender, arrival time and subject separately from its selectable files. */
function MessageHeading({ message }: { message: ReceivedMessageDto }) {
  const { formatDate } = useDateInputFormatter();
  const time = new Date(message.receivedAt).toLocaleTimeString(
    intl.getInitOptions().currentLocale,
    { hour: '2-digit', minute: '2-digit' },
  );
  return (
    <div className={styles.heading}>
      <div className={styles.inline}>
        <Text ellipsize dir="auto" title={message.sender}>
          {message.sender}
        </Text>
        <time dateTime={message.receivedAt}>
          {formatDate(message.receivedAt)} · <bdi>{time}</bdi>
        </time>
      </div>
      <Text ellipsize dir="auto" title={message.subject}>
        {message.subject || intl.get('inbox.no_subject')}
      </Text>
    </div>
  );
}

/** Select the next pending file by default while keeping a user's explicit focus stable across refreshes. */
function activeFile(messages: ReceivedMessageDto[], focused?: number) {
  let first: { file: ReceivedFileDto; message: ReceivedMessageDto } | undefined;
  let pending: typeof first;
  for (const message of messages) {
    for (const file of message.files) {
      if (file.id === focused) return { message, file };
      if (!first) first = { message, file };
      if (!pending && file.status === 'pending') pending = { message, file };
    }
  }
  return pending ?? first;
}

/** Group recent deliveries, preview individual files and act only on explicit selections. */
export function ReceivedMessages({ inbox, workspace, onFiled }: ReviewProps) {
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'all' | 'pending'>('all');
  const [focused, setFocused] = useState<number>();
  const [checked, setChecked] = useState<number[]>([]);
  const [discard, setDiscard] = useState<ReceivedFileDto[]>([]);
  const { data, isLoading, isError, refetch } = useReceivedMessages({
    page,
    view,
  });
  const change = useInboxChange();
  const messages = data?.messages ?? [];
  const current = activeFile(messages, focused);
  const selection: ReceivedFileDto[] = [];
  for (const message of messages) {
    for (const file of message.files) {
      if (selectable(file) && checked.includes(file.id)) selection.push(file);
    }
  }
  const canSubmit =
    selection.length > 0 &&
    selection.every(
      /** Never submit an attachment whose scan did not finish. */
      (file) => file.status === 'pending',
    );
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  /** Reset checkboxes and preview when changing pages or filters. */
  function navigate(next: number, filter = view) {
    setPage(next);
    setView(filter);
    setChecked([]);
    setFocused(undefined);
  }

  /** Include recent automatic additions, blocked files and other outcomes. */
  function all() {
    navigate(1, 'all');
  }

  /** Limit results to messages with items still needing attention. */
  function pending() {
    navigate(1, 'pending');
  }

  /** Retrieve the previous page of recent mail. */
  function previous() {
    navigate(Math.min(pages, page - 1));
  }

  /** Retrieve the next page of recent mail. */
  function next() {
    navigate(page + 1);
  }

  /** Refresh the current list after a connection error. */
  function retry() {
    void refetch();
  }

  /** Check at most one API batch of visible, actionable files. */
  function toggle(id: number) {
    setChecked(
      checked.includes(id)
        ? checked.filter(
            /** Drop the unchecked file while preserving the rest. */
            (value) => value !== id,
          )
        : [...checked, id],
    );
  }

  /** Freeze the exact selection shown by the confirmation even when a new delivery arrives. */
  function askDiscard() {
    setDiscard(selection);
  }

  /** Cancel discard without changing the chosen files. */
  function cancel() {
    setDiscard([]);
  }

  /** Leave unsuccessful items selected and share only the explicitly chosen pending files. */
  async function apply(action: 'submit' | 'discard', files: ReceivedFileDto[]) {
    if (!files.length || change.isPending) return;
    try {
      const results = await change.mutateAsync({
        action,
        fileIds: files.map(
          /** Pass only IDs to the membership-scoped server endpoint. */
          (file) => file.id,
        ),
      });
      if (!results) return;
      const failed: number[] = [];
      for (const result of results)
        if (!result.success) failed.push(result.fileId);
      const count = files.length - failed.length;
      setChecked(failed);
      setFocused(failed[0]);
      if (count && action === 'submit') onFiled();
      if (!failed.length && view === 'pending') setPage(1);
      AppToaster.show({
        intent: failed.length ? Intent.WARNING : Intent.SUCCESS,
        message: failed.length
          ? intl.get('inbox.partial', { count: failed.length })
          : intl.get(action === 'submit' ? 'inbox.added' : 'inbox.discarded', {
              count,
            }),
      });
    } catch {
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('inbox.error'),
      });
    } finally {
      cancel();
    }
  }

  /** Add the checked clean attachments to this workspace's document library. */
  function submit() {
    if (canSubmit) void apply('submit', selection);
  }

  /** Permanently discard only the items the owner confirmed. */
  function confirm() {
    void apply('discard', discard);
  }

  return (
    <>
      <div className={styles.body}>
        <div className={styles.list}>
          <div className={styles.filters}>
            <ButtonGroup minimal>
              <Button
                active={view === 'all'}
                disabled={change.isPending}
                onClick={all}
                text={intl.get('inbox.recent')}
              />
              <Button
                active={view === 'pending'}
                disabled={change.isPending}
                onClick={pending}
                text={
                  intl.get('inbox.review') + ' (' + inbox.pendingCount + ')'
                }
              />
            </ButtonGroup>
          </div>
          <div className={styles.scroll} key={view + '-' + page}>
            {isLoading ? (
              <div className={styles.center}>
                <Spinner size={26} />
              </div>
            ) : isError ? (
              <div className={styles.center} role="alert">
                {intl.get('inbox.load_error')}
                <Button text={intl.get('report.retry')} onClick={retry} />
              </div>
            ) : !messages.length ? (
              <div className={styles.center}>
                <InboxIcon size={30} />
                <strong>
                  {intl.get(
                    view === 'pending' ? 'inbox.none_pending' : 'inbox.empty',
                  )}
                </strong>
                {view === 'pending' ? (
                  <Button
                    minimal
                    onClick={all}
                    text={intl.get('inbox.recent')}
                  />
                ) : (
                  <span>{intl.get('inbox.empty_help')}</span>
                )}
              </div>
            ) : (
              messages.map(
                /** Group files by the provider receipt instead of the untrusted email subject. */
                (message) => (
                  <section key={message.id} className={styles.group}>
                    <MessageHeading message={message} />
                    {!message.files.length && (
                      <p>{intl.get('inbox.no_files')}</p>
                    )}
                    {message.files.map(
                      /** Match selections and previews by tenant file ID. */
                      (file) => (
                        <ReceivedFileRow
                          key={file.id}
                          file={file}
                          active={current?.file.id === file.id}
                          checked={checked.includes(file.id)}
                          disabled={
                            change.isPending ||
                            (selection.length >= 50 &&
                              !checked.includes(file.id))
                          }
                          onFocus={setFocused}
                          onToggle={toggle}
                        />
                      ),
                    )}
                    {message.omittedCount > 0 && (
                      <p>
                        {intl.get('inbox.omitted', {
                          count: message.omittedCount,
                        })}
                      </p>
                    )}
                  </section>
                ),
              )
            )}
          </div>
          {(pages > 1 || page > 1) && (
            <div className={styles.pagination}>
              <Button
                minimal
                icon={<ChevronLeftIcon />}
                aria-label={intl.get('previous')}
                disabled={page <= 1 || change.isPending}
                onClick={previous}
              />
              <span>
                {page} / {pages}
              </span>
              <Button
                minimal
                icon={<ChevronRightIcon />}
                aria-label={intl.get('next')}
                disabled={page >= pages || change.isPending}
                onClick={next}
              />
            </div>
          )}
        </div>
        {current && !isError ? (
          <ReceivedFilePreview
            key={current.file.id + '-' + current.file.status}
            {...current}
          />
        ) : (
          <div className={styles.placeholder}>
            <div className={styles.illustration}>
              <InboxIcon size={34} />
            </div>
            <h3>{intl.get('inbox.preview')}</h3>
            <p>{intl.get('inbox.limits')}</p>
          </div>
        )}
      </div>
      <div className={styles.footer}>
        <div className={styles.notice}>
          <strong role="status">
            {selection.length
              ? intl.get('documents.selected', { count: selection.length })
              : intl.get('inbox.private')}
          </strong>
          <small>
            {intl.get(
              selection.length && !canSubmit
                ? 'inbox.failed_selection'
                : 'inbox.share',
              { workspace },
            )}
          </small>
        </div>
        <div className={styles.inline}>
          <Button
            minimal
            intent={Intent.DANGER}
            icon={<TrashIcon />}
            disabled={!selection.length || change.isPending || isError}
            onClick={askDiscard}
            text={intl.get('inbox.discard')}
          />
          <Button
            intent={Intent.PRIMARY}
            disabled={!canSubmit || change.isPending || isError}
            loading={change.isPending && change.variables?.action === 'submit'}
            onClick={submit}
            text={intl.get('inbox.add')}
          />
        </div>
      </div>
      <Alert
        isOpen={discard.length > 0}
        intent={Intent.DANGER}
        loading={change.isPending}
        cancelButtonText={intl.get('cancel')}
        confirmButtonText={intl.get('inbox.discard')}
        onConfirm={confirm}
        onCancel={cancel}
      >
        <strong>
          {intl.get('inbox.confirm_discard', { count: discard.length })}
        </strong>
        <ul className={styles.discard}>
          {discard.map(
            /** Name the exact files selected for permanent removal. */
            (file) => (
              <li key={file.id}>
                <bdi>{file.fileName}</bdi>
              </li>
            ),
          )}
        </ul>
      </Alert>
    </>
  );
}
