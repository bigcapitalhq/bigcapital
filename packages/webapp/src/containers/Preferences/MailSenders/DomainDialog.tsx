import {
  Button,
  Callout,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import {
  ArrowsCwIcon,
  CheckIcon,
  ClipboardIcon,
} from '@blueprintjs/icons/next';
import intl from 'react-intl-universal';
import { DomainStatus } from './DomainCard';
import styles from './MailSenders.module.scss';
import type { DomainProps } from './DomainCard';
import type { MailDomain } from '@/hooks/query/mail-senders/queries';
import { Group, Stack } from '@/components';
import { useClipboard } from '@/hooks/utils/useClipboard';

/**
 * Displays a DNS entry exactly as issued and copies the full untruncated value.
 */
function DnsField({ label, value }: { label: string; value: string }) {
  const clipboard = useClipboard();

  /**
   * Copies the DNS entry and keeps manual selection available on failure.
   */
  function copy() {
    clipboard.reset();
    clipboard.copy(value);
  }

  return (
    <div>
      <div className={Classes.TEXT_MUTED}>{label}</div>
      <InputGroup
        readOnly
        aria-label={label}
        value={value}
        dir="ltr"
        title={value}
        style={{ fontFamily: 'monospace' }}
        rightElement={
          <Button
            icon={clipboard.copied ? <CheckIcon /> : <ClipboardIcon />}
            minimal
            onClick={copy}
            aria-label={intl.get('mail_senders.copy', { label })}
            title={intl.get('mail_senders.copy', { label })}
          />
        }
      />
      {clipboard.error && (
        <small role="alert">{intl.get('mail_senders.copy_error')}</small>
      )}
    </div>
  );
}

/**
 * Renders one record with the provider's type, priority, TTL and verification status.
 */
function renderRecord(record: MailDomain['records'][number], index: number) {
  return (
    <Stack key={index} spacing={10} className={styles.record}>
      <Group position="apart" spacing={8}>
        <Group spacing={10}>
          <strong>
            {record.record} · {record.type}
          </strong>
          <span className={Classes.TEXT_MUTED}>TTL {record.ttl}</span>
          {record.priority != null && (
            <span>
              {intl.get('mail_senders.priority', { priority: record.priority })}
            </span>
          )}
        </Group>
        <DomainStatus status={record.status} />
      </Group>
      <div className={styles.fields}>
        <DnsField label={intl.get('mail_senders.host')} value={record.name} />
        <DnsField label={intl.get('mail_senders.value')} value={record.value} />
      </div>
    </Stack>
  );
}

/**
 * Lets the organization publish DNS records, request verification and check progress.
 */
export function DomainDialog({ domain, actions }: DomainProps) {
  const verified = domain.status === 'verified';
  const pending = domain.status === 'pending';
  const missing = domain.status === 'missing';
  const disabled = domain.status === 'sending_disabled';

  /**
   * Queues a DNS verification after the records have been published.
   */
  function verify() {
    actions.submit({ type: 'verify', id: domain.id });
  }

  /**
   * Reads the current provider result without restarting verification.
   */
  function refresh() {
    actions.submit({ type: 'refresh', id: domain.id });
  }

  /**
   * Explains the impact of disconnecting the whole domain before removal.
   */
  function disconnect() {
    actions.open({
      type: 'disconnect',
      id: domain.id,
      message: intl.get('mail_senders.confirm_disconnect', {
        domain: domain.name,
      }),
    });
  }

  return (
    <Dialog
      isOpen
      onClose={actions.close}
      style={{ width: 740, maxWidth: '95vw' }}
      title={
        <Group spacing={10}>
          <bdi>{domain.name}</bdi>
          <DomainStatus status={domain.status} />
        </Group>
      }
    >
      <DialogBody>
        <Stack spacing={12}>
          {verified ? (
            <Callout intent={Intent.SUCCESS}>
              {intl.get('mail_senders.ready')}
            </Callout>
          ) : missing ? (
            <Callout intent={Intent.WARNING}>
              {intl.get('mail_senders.missing')}
            </Callout>
          ) : disabled ? (
            <Callout intent={Intent.WARNING}>
              {intl.get('mail_senders.sending_disabled')}
            </Callout>
          ) : (
            <>
              {!pending && <div>{intl.get('mail_senders.instructions')}</div>}
              {domain.status !== 'not_started' && (
                <Callout intent={pending ? Intent.PRIMARY : Intent.WARNING}>
                  {intl.get(
                    pending ? 'mail_senders.pending' : 'mail_senders.failed',
                  )}
                </Callout>
              )}
            </>
          )}
          {!missing && domain.records.map(renderRecord)}
        </Stack>
      </DialogBody>
      <DialogFooter
        className={styles.footer}
        actions={
          <>
            <Button onClick={actions.close} disabled={actions.busy}>
              {intl.get('close')}
            </Button>
            {!missing && (
              <Button
                icon={<ArrowsCwIcon />}
                onClick={refresh}
                loading={actions.pending?.type === 'refresh'}
                disabled={actions.busy}
                data-testId="mail-domain-refresh"
              >
                {intl.get('mail_senders.refresh')}
              </Button>
            )}
            {!missing && !verified && !pending && !disabled && (
              <Button
                intent={Intent.PRIMARY}
                onClick={verify}
                loading={actions.pending?.type === 'verify'}
                disabled={actions.busy}
                data-testId="mail-domain-verify"
              >
                {intl.get('mail_senders.verify_dns')}
              </Button>
            )}
          </>
        }
      >
        {!missing && (
          <Button
            minimal
            intent={Intent.DANGER}
            onClick={disconnect}
            disabled={actions.busy}
            data-testId="mail-domain-disconnect"
          >
            {intl.get('mail_senders.disconnect')}
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}
