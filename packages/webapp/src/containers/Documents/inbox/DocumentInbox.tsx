import { Button, Dialog, Intent, NavbarDivider, Tag } from '@blueprintjs/core';
import {
  ArrowLeftIcon,
  CopyIcon,
  EnvelopeIcon,
  GearIcon,
  InboxIcon,
} from '@blueprintjs/icons/next';
import { useRef, useState } from 'react';
import intl from 'react-intl-universal';
import styles from './DocumentInbox.module.scss';
import { InboxSettings } from './InboxSettings';
import { ReceivedMessages } from './ReceivedMessages';
import type { DocumentInboxDto } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import {
  useDocumentInbox,
  useInboxChange,
} from '@/hooks/query/attachments/inbox';
import { useCurrentOrganizationName } from '@/hooks/query/organization';

/** Offer explicit setup before anyone can deliver mail into this workspace. */
function CreateInbox({ workspace }: { workspace: string }) {
  const change = useInboxChange();

  /** Assign a private receiving address without collecting another email address. */
  function create() {
    change.mutate({ action: 'create' });
  }

  return (
    <div className={styles.start}>
      <div className={styles.illustration}>
        <EnvelopeIcon size={32} />
      </div>
      <h3>{intl.get('inbox.create_heading')}</h3>
      <p>{intl.get('inbox.intro', { workspace })}</p>
      <Button
        intent={Intent.PRIMARY}
        loading={change.isPending}
        onClick={create}
        text={intl.get('inbox.create')}
      />
      {change.isError && <p role="alert">{intl.get('inbox.error')}</p>}
      <small>{intl.get('inbox.limits')}</small>
    </div>
  );
}

/** Keep the address selectable even in browsers where clipboard access is denied. */
function InboxAddress({
  inbox,
  onSettings,
}: {
  inbox: DocumentInboxDto;
  onSettings: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const active = inbox.receiving && inbox.enabled && Boolean(inbox.address);

  /** Prefer the browser clipboard and leave the text selected for a manual copy on failure. */
  async function copy() {
    if (!inbox.address) return;
    try {
      await navigator.clipboard.writeText(inbox.address);
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: intl.get('inbox.copied'),
      });
    } catch {
      field.current?.focus();
      field.current?.select();
      AppToaster.show({ message: intl.get('inbox.copy_manual') });
    }
  }

  return (
    <div className={styles.address}>
      <EnvelopeIcon />
      {active ? (
        <>
          <input
            ref={field}
            aria-label={intl.get('inbox.address')}
            dir="ltr"
            readOnly
            value={inbox.address}
          />
          <Button
            minimal
            icon={<CopyIcon />}
            onClick={copy}
            text={intl.get('inbox.copy')}
          />
        </>
      ) : (
        <span className={styles.pause}>
          {intl.get(inbox.receiving ? 'inbox.disabled' : 'inbox.paused')}
        </span>
      )}
      <NavbarDivider />
      <Button
        minimal
        icon={<GearIcon />}
        onClick={onSettings}
        text={intl.get('inbox.settings')}
      />
    </div>
  );
}

/** Surface the owner's private queue beside Upload documents, scoped to this login and workspace. */
export function DocumentInbox({ onFiled }: { onFiled: () => void }) {
  const [view, setView] = useState<'closed' | 'review' | 'settings'>('closed');
  const open = view !== 'closed';
  const { data: inbox, isError, refetch } = useDocumentInbox(open);
  const workspace = useCurrentOrganizationName();

  /** Close the dialog and release the current selection and any private preview. */
  function close() {
    setView('closed');
  }

  /** Open the inbox and fetch current receipt counts. */
  function review() {
    setView('review');
    void refetch();
  }

  /** Keep personal configuration separate from selecting documents. */
  function settings() {
    setView('settings');
  }

  if (!inbox?.available) return null;
  const setup = !inbox.address && inbox.receiving;
  const compact = setup || view === 'settings';

  return (
    <>
      <Button
        minimal
        icon={<InboxIcon />}
        onClick={review}
        text={intl.get('inbox.title')}
        endIcon={
          inbox.pendingCount > 0 ? (
            <Tag round intent={Intent.PRIMARY}>
              {inbox.pendingCount}
            </Tag>
          ) : undefined
        }
      />
      {open && (
        <Dialog
          isOpen
          onClose={close}
          className={compact ? styles.compact : styles.dialog}
          title={
            <div className={styles.title}>
              {view === 'settings' && (
                <Button
                  minimal
                  icon={<ArrowLeftIcon />}
                  aria-label={intl.get('inbox.back')}
                  onClick={review}
                />
              )}
              <span>
                {intl.get(
                  view === 'settings' ? 'inbox.settings' : 'inbox.title',
                )}
              </span>
              <small dir="auto">{workspace}</small>
            </div>
          }
        >
          {isError ? (
            <div className={styles.start} role="alert">
              {intl.get('inbox.load_error')}
              <Button text={intl.get('report.retry')} onClick={review} />
            </div>
          ) : setup ? (
            <CreateInbox workspace={workspace} />
          ) : view === 'settings' ? (
            <InboxSettings inbox={inbox} onBack={review} />
          ) : (
            <>
              <InboxAddress inbox={inbox} onSettings={settings} />
              <ReceivedMessages
                workspace={workspace}
                inbox={inbox}
                onFiled={onFiled}
              />
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
