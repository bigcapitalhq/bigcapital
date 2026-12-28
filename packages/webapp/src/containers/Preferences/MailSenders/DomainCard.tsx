import { Button, Classes, Intent, Tag } from '@blueprintjs/core';
import { PencilIcon, TrashIcon } from '@blueprintjs/icons/next';
import intl from 'react-intl-universal';
import styles from './MailSenders.module.scss';
import type { MailActions } from './MailSendersPage';
import type {
  MailDomain,
  MailSender,
} from '@/hooks/query/mail-senders/queries';
import { Card, Group } from '@/components';

export interface DomainProps {
  domain: MailDomain;
  actions: MailActions;
}

/**
 * Shows the provider's verification result without implying a partial match can send.
 */
export function DomainStatus({ status }: { status: string }) {
  const failure = [
    'missing',
    'failed',
    'temporary_failure',
    'partially_failed',
  ].includes(status);
  const intent =
    status === 'verified'
      ? Intent.SUCCESS
      : failure
        ? Intent.DANGER
        : Intent.WARNING;
  return (
    <Tag minimal intent={intent}>
      {intl.get('mail_senders.status.' + status).defaultMessage(status)}
    </Tag>
  );
}

/**
 * Lists a domain's senders and starts setup once an inbox has been verified.
 */
export function DomainCard({ domain, actions }: DomainProps) {
  const connected =
    domain.status !== 'unconnected' && domain.status !== 'missing';

  /**
   * Checks whether this address has passed inbox verification.
   */
  function verified(sender: MailSender) {
    return sender.verified;
  }

  /**
   * Opens the stored records or requests new ones from Resend.
   */
  function authenticate() {
    if (connected) actions.open({ type: 'dns', id: domain.id });
    else actions.submit({ type: 'connect', id: domain.id });
  }

  /**
   * Renders each identity with its verification and primary status.
   */
  function renderSender(sender: MailSender) {
    return (
      <SenderRow
        key={sender.id}
        sender={sender}
        domain={domain}
        actions={actions}
      />
    );
  }

  return (
    <Card className={styles.domain}>
      <Group position="apart" className={styles.header} spacing={10}>
        <Group spacing={10}>
          <h3 dir="ltr">{domain.name}</h3>
          <DomainStatus status={domain.status} />
        </Group>
        {connected || domain.senders.some(verified) ? (
          <Button
            small
            intent={Intent.PRIMARY}
            minimal
            disabled={actions.busy}
            loading={
              actions.pending?.type === 'connect' &&
              actions.pending.id === domain.id
            }
            onClick={authenticate}
            data-testId={connected ? 'mail-domain-dns' : 'mail-domain-connect'}
          >
            {intl.get(
              connected ? 'mail_senders.dns' : 'mail_senders.authenticate',
            )}
          </Button>
        ) : (
          <span className={Classes.TEXT_MUTED}>
            {intl.get('mail_senders.verify_first')}
          </span>
        )}
      </Group>
      {domain.senders.map(renderSender)}
    </Card>
  );
}

/**
 * Limits primary sender selection to verified inboxes on authenticated domains.
 */
function SenderRow({
  sender,
  domain,
  actions,
}: DomainProps & { sender: MailSender }) {
  /**
   * Opens the mailbox verification form for this address.
   */
  function verify() {
    actions.open({ type: 'verifyEmail', sender });
  }

  /**
   * Sets this sender as the organization's default.
   */
  function makePrimary() {
    actions.submit({ type: 'primary', id: sender.id });
  }

  /**
   * Opens the display name editor.
   */
  function edit() {
    actions.open({ type: 'sender', sender });
  }

  /**
   * Warns when deleting the last address will also disconnect its domain.
   */
  function remove() {
    const last =
      domain.senders.length === 1 &&
      domain.status !== 'unconnected' &&
      domain.status !== 'missing';
    const message = intl.get(
      last ? 'mail_senders.confirm_last' : 'mail_senders.confirm_remove',
      {
        email: sender.email,
        domain: domain.name,
      },
    );
    actions.open({ type: 'remove', id: sender.id, message });
  }

  return (
    <div className={styles.sender}>
      <Group spacing={8}>
        <span>{sender.name}</span>
        {sender.primary && (
          <Tag minimal intent={Intent.PRIMARY}>
            {intl.get('mail_senders.primary')}
          </Tag>
        )}
      </Group>
      <bdi dir="ltr">{sender.email}</bdi>
      <Group spacing={4} position="right">
        {!sender.verified ? (
          <Button
            small
            minimal
            intent={Intent.PRIMARY}
            onClick={verify}
            disabled={actions.busy}
            data-testId="mail-sender-verify"
          >
            {intl.get('mail_senders.verify_email')}
          </Button>
        ) : !sender.primary && domain.status === 'verified' ? (
          <Button
            small
            minimal
            onClick={makePrimary}
            loading={
              actions.pending?.type === 'primary' &&
              actions.pending.id === sender.id
            }
            disabled={actions.busy}
            data-testId="mail-sender-primary"
          >
            {intl.get('mail_senders.make_primary')}
          </Button>
        ) : null}
        <Button
          small
          minimal
          icon={<PencilIcon />}
          aria-label={intl.get('edit')}
          title={intl.get('edit')}
          onClick={edit}
          disabled={actions.busy}
          data-testId="mail-sender-edit"
        />
        <Button
          small
          minimal
          icon={<TrashIcon />}
          aria-label={intl.get('mail_senders.remove')}
          title={intl.get('mail_senders.remove')}
          disabled={actions.busy}
          onClick={remove}
          data-testId="mail-sender-delete"
        />
      </Group>
    </div>
  );
}
