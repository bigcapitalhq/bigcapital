import {
  Button,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  FormGroup,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import type { MailActions } from './MailSendersPage';
import type { MailSender } from '@/hooks/query/mail-senders/queries';
import type { FormEvent } from 'react';

interface SenderProps {
  actions: MailActions;
  sender?: MailSender;
}

/** Adds a sender or updates its display name while keeping the address fixed. */
export function SenderDialog({ actions, sender }: SenderProps) {
  /** Submits only the fields allowed for this operation. */
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name')).trim();
    if (sender) actions.submit({ type: 'edit', id: sender.id, name });
    else
      actions.submit({
        type: 'add',
        name,
        email: String(data.get('email')).trim(),
      });
  }

  return (
    <Dialog
      isOpen
      onClose={actions.close}
      style={{ maxWidth: '95vw' }}
      title={intl.get(sender ? 'mail_senders.edit' : 'mail_senders.new')}
    >
      <form onSubmit={save}>
        <DialogBody>
          <FormGroup
            label={intl.get('mail_senders.name')}
            labelFor="mail-sender-name"
          >
            <InputGroup
              id="mail-sender-name"
              name="name"
              required
              autoFocus
              defaultValue={sender?.name}
              maxLength={100}
              pattern=".*\S.*"
              data-testId="mail-sender-name"
            />
          </FormGroup>
          <FormGroup
            label={intl.get('email')}
            labelFor="mail-sender-email"
            helperText={!sender && intl.get('mail_senders.code_hint')}
          >
            <InputGroup
              id="mail-sender-email"
              name="email"
              type="email"
              dir="ltr"
              required
              defaultValue={sender?.email}
              disabled={!!sender}
              maxLength={254}
              placeholder="billing@example.com"
              data-testId="mail-sender-email"
            />
          </FormGroup>
        </DialogBody>
        <DialogFooter
          actions={
            <>
              <Button onClick={actions.close} disabled={actions.busy}>
                {intl.get('cancel')}
              </Button>
              <Button
                type="submit"
                intent={Intent.PRIMARY}
                loading={actions.busy}
                data-testId="mail-sender-save"
              >
                {intl.get(sender ? 'save' : 'mail_senders.send_code')}
              </Button>
            </>
          }
        />
      </form>
    </Dialog>
  );
}

interface VerifyEmailProps {
  actions: MailActions;
  sender: MailSender;
  sentAt?: number;
}

/** Confirms inbox ownership and lets users request a fresh six-digit code. */
export function VerifyEmailDialog({
  actions,
  sender,
  sentAt,
}: VerifyEmailProps) {
  const [now, setNow] = useState(Date.now);
  const seconds = sentAt
    ? Math.max(0, Math.ceil((sentAt + 60000 - now) / 1000))
    : 0;

  /** Counts down from the last successful code request while the dialog is open. */
  function scheduleTick() {
    if (!seconds) return;
    /** Recomputes the remaining time using wall clock time after an inactive tab resumes. */
    function tick() {
      setNow(Date.now());
    }
    const timeout = window.setTimeout(tick, 1000);
    /** Cancels the pending timer on close or when a new code arrives. */
    return function cancelTick() {
      window.clearTimeout(timeout);
    };
  }
  useEffect(scheduleTick, [seconds]);

  /** Keeps leading zeros in the email code. */
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code'));
    actions.submit({ type: 'verifyEmail', id: sender.id, code });
  }

  /** Asks the server to send a replacement code to the saved address. */
  function resend() {
    actions.submit({ type: 'resend', id: sender.id });
  }

  return (
    <Dialog
      isOpen
      title={intl.get('mail_senders.verify_email')}
      onClose={actions.close}
      style={{ maxWidth: '95vw' }}
    >
      <form onSubmit={confirm}>
        <DialogBody>
          <p className={Classes.TEXT_MUTED}>
            {intl.get('mail_senders.check_inbox', { email: sender.email })}
          </p>
          <FormGroup
            label={intl.get('mail_senders.code')}
            labelFor="mail-sender-code"
          >
            <InputGroup
              id="mail-sender-code"
              name="code"
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              dir="ltr"
              placeholder="123456"
              data-testId="mail-sender-code"
            />
          </FormGroup>
          <Button
            minimal
            small
            onClick={resend}
            loading={actions.pending?.type === 'resend'}
            disabled={actions.busy || seconds > 0}
            data-testId="mail-sender-resend"
          >
            {seconds
              ? intl.get('mail_senders.resend_in', { seconds })
              : intl.get('mail_senders.resend')}
          </Button>
        </DialogBody>
        <DialogFooter
          actions={
            <>
              <Button onClick={actions.close} disabled={actions.busy}>
                {intl.get('close')}
              </Button>
              <Button
                type="submit"
                intent={Intent.PRIMARY}
                loading={actions.pending?.type === 'verifyEmail'}
                disabled={actions.busy}
                data-testId="mail-sender-confirm"
              >
                {intl.get('mail_senders.verify_email')}
              </Button>
            </>
          }
        />
      </form>
    </Dialog>
  );
}
