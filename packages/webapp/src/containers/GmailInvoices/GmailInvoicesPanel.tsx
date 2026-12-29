import {
  Button,
  Callout,
  InputGroup,
  Intent,
  ProgressBar,
  Tab,
  Tabs,
} from '@blueprintjs/core';
import moment from 'moment';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { AttachmentPreviewDialog } from './AttachmentPreviewDialog';
import { AttachmentsTable } from './AttachmentsTable';
import { BlockedSenders } from './BlockedSenders';
import { downloadAttachment, fetchMessage, GmailApiError } from './gmailApi';
import styles from './GmailInvoices.module.scss';
import { useFetchInvoices } from './useFetchInvoices';
import {
  GmailConnectionError,
  GOOGLE_CLIENT_ID,
  useGmailConnection,
} from './useGmailConnection';
import { useGmailInvoicesState } from './useGmailInvoicesState';
import {
  DATE_FORMAT,
  getMessageKey,
  getSenderAddress,
  parseBlockedSender,
  splitAttachments,
} from './utils';
import type { FetchedAttachment } from './utils';
import { AppToaster } from '@/components';
import { ContentLoading } from '@/components/Loading';
import { useAiAssistantStatus } from '@/hooks/query/ai-assistant';
import { useUploadAttachments } from '@/hooks/query/attachments';

const DEFAULT_DAYS = 30;

const showToast = (message: string, intent: Intent) =>
  AppToaster.show({ message, intent });

const getErrorMessage = (error: unknown): string => {
  if (error instanceof GmailConnectionError) {
    return intl.get(`gmail_invoices.error.${error.code}`);
  }
  if (error instanceof GmailApiError) {
    const code =
      { 401: 'expired', 403: 'forbidden', 404: 'not_found' }[error.status] ??
      'gmail';
    return intl.get(`gmail_invoices.error.${code}`);
  }
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return intl.get('gmail_invoices.error.storage_full');
  }
  const { status } = (error ?? {}) as { status?: number };
  return intl.get(
    status === 502 || status === 503
      ? 'gmail_invoices.error.local_ai'
      : 'gmail_invoices.error.unknown',
  );
};

/** Finds the invoices attached to the emails of Gmail, see the feature flag. */
export function GmailInvoicesPanel() {
  const today = moment().format(DATE_FORMAT);
  const [sinceDate, setSinceDate] = useState(() =>
    moment().subtract(DEFAULT_DAYS, 'days').format(DATE_FORMAT),
  );
  const [selectedTab, setSelectedTab] = useState('board');
  const [busyKeys, setBusyKeys] = useState<string[]>([]);
  const [preview, setPreview] = useState<File | null>(null);

  const { data: aiStatus, isLoading: isStatusLoading } = useAiAssistantStatus();
  const { state, actions } = useGmailInvoicesState();
  const { session, scriptStatus, connect, expire, disconnect } =
    useGmailConnection();
  const { fetchInvoices, stop, progress } = useFetchInvoices(actions);
  const { mutateAsync: uploadDocument } = useUploadAttachments();

  const { board, fetched } = splitAttachments(state);
  const isLocalAiReady = !!aiStatus?.invoiceClassification;
  const isDateValid =
    moment(sinceDate, DATE_FORMAT, true).isValid() && sinceDate <= today;

  const handleError = (error: unknown) => {
    if (error instanceof GmailApiError && error.status === 401) expire();
    showToast(getErrorMessage(error), Intent.DANGER);
  };

  const handleConnect = () => {
    connect().catch(handleError);
  };

  const handleFetch = async () => {
    try {
      const count = await fetchInvoices(await connect(), sinceDate);
      if (count === null) return;

      showToast(
        intl.get('gmail_invoices.fetch_success', { count }),
        Intent.SUCCESS,
      );
    } catch (error) {
      handleError(error);
    }
  };

  /** Downloads the file from Gmail, which may ask to sign in again. */
  const withFile = async (
    attachment: FetchedAttachment,
    callback: (file: File) => Promise<void> | void,
  ) => {
    const { key, account } = attachment;
    setBusyKeys((keys) => [...keys, key]);
    try {
      const { token } = await connect(account);
      await callback(await downloadAttachment(token, attachment));
    } catch (error) {
      handleError(error);
    } finally {
      setBusyKeys((keys) => keys.filter((busyKey) => busyKey !== key));
    }
  };

  const handleSave = (attachment: FetchedAttachment) =>
    withFile(attachment, async (file) => {
      await uploadDocument({ file });
      actions.decide(attachment.key, 'saved');
      showToast(
        intl.get('gmail_invoices.save_success', { name: attachment.name }),
        Intent.SUCCESS,
      );
    });

  const handleDiscard = ({ key }: FetchedAttachment) => {
    try {
      actions.decide(key, 'discarded');
    } catch (error) {
      handleError(error);
    }
  };

  const handleBlock = (rule: string): boolean => {
    try {
      actions.blockSender(rule);
    } catch (error) {
      handleError(error);
      return false;
    }
    showToast(
      intl.get('gmail_invoices.block_success', { sender: rule }),
      Intent.SUCCESS,
    );
    return true;
  };

  const handleUnblock = (rule: string) => {
    try {
      actions.unblockSender(rule);
    } catch (error) {
      handleError(error);
    }
  };

  /**
   * Asks Gmail for the address of an attachment that was fetched without it,
   * and of the others with the same sender name, to hide all of them.
   */
  const findSenderAddress = async (
    attachment: FetchedAttachment,
  ): Promise<string> => {
    const { account, messageId, sender } = attachment;
    const { token } = await connect(account);
    const address = getSenderAddress(await fetchMessage(token, messageId));
    actions.setSenderAddress(getMessageKey(account, messageId), address);

    const otherIds = new Set(
      state.attachments
        .filter(
          (other) =>
            !other.senderAddress &&
            other.account === account &&
            other.sender === sender &&
            other.messageId !== messageId,
        )
        .map((other) => other.messageId),
    );
    for (const id of otherIds) {
      try {
        const message = await fetchMessage(token, id);
        actions.setSenderAddress(
          getMessageKey(account, id),
          getSenderAddress(message),
        );
      } catch (error) {
        // The email was deleted meanwhile.
        const isDeleted =
          error instanceof GmailApiError && error.status === 404;
        if (!isDeleted) throw error;
      }
    }
    return address;
  };

  const handleBlockAttachment = async (attachment: FetchedAttachment) => {
    const { key } = attachment;
    setBusyKeys((keys) => [...keys, key]);
    try {
      const rule = parseBlockedSender(
        attachment.senderAddress || (await findSenderAddress(attachment)),
      );
      if (rule) handleBlock(rule);
      else
        showToast(intl.get('gmail_invoices.block_no_address'), Intent.DANGER);
    } catch (error) {
      handleError(error);
    } finally {
      setBusyKeys((keys) => keys.filter((busyKey) => busyKey !== key));
    }
  };

  const tableProps = {
    busyKeys,
    onPreview: (attachment: FetchedAttachment) =>
      withFile(attachment, setPreview),
    onSave: handleSave,
    onDiscard: handleDiscard,
    onBlock: handleBlockAttachment,
  };

  if (isStatusLoading) return <ContentLoading />;

  return (
    <>
      <div className={styles.page}>
        {!GOOGLE_CLIENT_ID && (
          <Callout intent={Intent.WARNING}>
            {intl.get('gmail_invoices.client_id_missing')}
          </Callout>
        )}
        {!isLocalAiReady && (
          <Callout intent={Intent.WARNING}>
            {intl.get('gmail_invoices.local_ai_missing')}
          </Callout>
        )}
        {scriptStatus === 'failed' && (
          <Callout intent={Intent.DANGER}>
            {intl.get('gmail_invoices.script_failed')}
          </Callout>
        )}

        <div className={styles.toolbar}>
          {session ? (
            <>
              <label className={styles.date}>
                {intl.get('gmail_invoices.since')}
                <InputGroup
                  type="date"
                  value={sinceDate}
                  max={today}
                  disabled={!!progress}
                  onChange={(event) => setSinceDate(event.target.value)}
                />
              </label>
              {progress ? (
                <Button icon="stop" onClick={stop}>
                  {intl.get('gmail_invoices.stop')}
                </Button>
              ) : (
                <Button
                  icon="refresh"
                  intent={Intent.PRIMARY}
                  disabled={!isLocalAiReady || !isDateValid}
                  onClick={handleFetch}
                >
                  {intl.get('gmail_invoices.fetch')}
                </Button>
              )}
              <span className={styles.account}>
                {session.account}
                <Button
                  variant="minimal"
                  size="small"
                  disabled={!!progress}
                  onClick={disconnect}
                >
                  {intl.get('gmail_invoices.disconnect')}
                </Button>
              </span>
            </>
          ) : (
            <Button
              icon="envelope"
              intent={Intent.PRIMARY}
              disabled={!GOOGLE_CLIENT_ID || scriptStatus !== 'ready'}
              onClick={handleConnect}
            >
              {intl.get('gmail_invoices.connect')}
            </Button>
          )}
        </div>

        {progress && (
          <div className={styles.progress} role="status">
            <ProgressBar
              intent={Intent.PRIMARY}
              value={
                progress.total === null
                  ? undefined
                  : progress.read / Math.max(progress.total, 1)
              }
            />
            {progress.total === null
              ? intl.get('gmail_invoices.searching')
              : intl.get('gmail_invoices.progress', {
                  read: progress.read,
                  total: progress.total,
                })}
          </div>
        )}

        <Tabs
          id="gmail-invoices"
          selectedTabId={selectedTab}
          onChange={(tab) => setSelectedTab(String(tab))}
          renderActiveTabPanelOnly
        >
          <Tab
            id="board"
            title={intl.get('gmail_invoices.board')}
            tagContent={board.length}
            panel={
              <AttachmentsTable
                {...tableProps}
                attachments={board}
                emptyMessage={intl.get('gmail_invoices.board_empty')}
              />
            }
          />
          <Tab
            id="fetched"
            title={intl.get('gmail_invoices.already_fetched')}
            tagContent={fetched.length}
            panel={
              <AttachmentsTable
                {...tableProps}
                attachments={fetched}
                emptyMessage={intl.get('gmail_invoices.fetched_empty')}
              />
            }
          />
          <Tab
            id="blocked"
            title={intl.get('gmail_invoices.blocked_senders')}
            tagContent={state.blockedSenders.length}
            panel={
              <BlockedSenders
                blockedSenders={state.blockedSenders}
                onBlock={handleBlock}
                onUnblock={handleUnblock}
              />
            }
          />
        </Tabs>
        <p className={styles.hint}>{intl.get('gmail_invoices.storage_hint')}</p>
      </div>

      {preview && (
        <AttachmentPreviewDialog
          file={preview}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}
