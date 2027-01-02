import {
  inboxPrefixLimit,
  inboxPrefixPattern,
  parseInboxAlias,
} from '@bigcapital/utils';
import { Button, Dialog, EditableText, Intent, Tag } from '@blueprintjs/core';
import {
  ArrowLeftIcon,
  CopyIcon,
  EnvelopeIcon,
  GearIcon,
  InboxIcon,
} from '@blueprintjs/icons/next';
import { useRef, useState, type KeyboardEvent } from 'react';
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

/** Edit the address prefix and keep the complete address selectable for manual copying. */
function InboxAddress({
  inbox,
  onSettings,
}: {
  inbox: DocumentInboxDto;
  onSettings: () => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string>();
  const change = useInboxChange();
  const address = inbox.receiving && inbox.enabled ? inbox.address : undefined;
  const [alias, domain] = address?.split('@') ?? [];
  const parts = alias ? parseInboxAlias(alias) : undefined;

  /** Keep keyboard focus in the dialog when EditableText removes its input. */
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) return;
    if (event.key === 'Escape') event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Enter') {
      requestAnimationFrame(
        /** Respect any focus movement that already happened during the edit. */
        () => {
          if (document.activeElement === document.body) field.current?.focus();
        },
      );
    }
  }

  /** Return to the last address supplied by the server. */
  function reset() {
    setDraft(undefined);
  }

  /** Save only the editable name and leave the private suffix and domain untouched. */
  async function save(value: string) {
    const prefix = value.trim().toLowerCase();
    if (!parts || prefix === parts.prefix) return reset();
    const limit = inboxPrefixLimit(domain);
    if (!inboxPrefixPattern.test(prefix) || prefix.length > limit) {
      reset();
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('inbox.invalid_prefix', { limit }),
      });
      return;
    }
    setDraft(prefix);
    try {
      await change.mutateAsync({ action: 'rename', prefix });
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: intl.get('inbox.rotated'),
      });
    } catch {
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('inbox.error'),
      });
    } finally {
      reset();
    }
  }

  /** Prefer the browser clipboard and leave the text selected for a manual copy on failure. */
  async function copy() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: intl.get('inbox.copied'),
      });
    } catch {
      if (field.current)
        window.getSelection()?.selectAllChildren(field.current);
      AppToaster.show({ message: intl.get('inbox.copy_manual') });
    }
  }

  return (
    <div className={styles.address}>
      <EnvelopeIcon className={styles.mutedIcon} />
      {address ? (
        <div className={styles.addressValue} dir="ltr">
          <div
            ref={field}
            className={styles.addressText}
            role="group"
            aria-label={intl.get('inbox.address')}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
          >
            {parts ? (
              <>
                <EditableText
                  className={styles.prefix}
                  minWidth={0}
                  selectAllOnFocus
                  disabled={change.isPending}
                  value={draft ?? parts.prefix}
                  placeholder="docs"
                  customInputAttributes={{
                    'aria-label': intl.get('inbox.prefix'),
                    autoCapitalize: 'none',
                    autoComplete: 'off',
                    spellCheck: false,
                  }}
                  onChange={setDraft}
                  onCancel={reset}
                  onConfirm={save}
                />
                -{parts.suffix}@{domain}
              </>
            ) : (
              address
            )}
          </div>
          <Button
            minimal
            size="small"
            aria-label={intl.get('inbox.copy')}
            title={intl.get('inbox.copy')}
            disabled={change.isPending}
            icon={<CopyIcon />}
            onClick={copy}
          />
        </div>
      ) : (
        <span className={styles.pause}>
          {intl.get(inbox.receiving ? 'inbox.disabled' : 'inbox.paused')}
        </span>
      )}
      <Button
        minimal
        size="small"
        icon={<GearIcon />}
        disabled={change.isPending}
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
