import {
  Button,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  Intent,
} from '@blueprintjs/core';
import { Form, Formik } from 'formik';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import * as Yup from 'yup';
import type { MailActions } from './MailSendersPage';
import type { MailSender } from '@/hooks/query/mail-senders/queries';
import type { FormikHelpers, FormikProps } from 'formik';
import { FFormGroup, FInputGroup } from '@/components';

interface SenderProps {
  actions: MailActions;
  sender?: MailSender;
}

type SenderFormValues = Pick<MailSender, 'name' | 'email'>;

/**
 * Adds a sender or updates its display name while keeping the address fixed.
 */
export function SenderDialog({ actions, sender }: SenderProps) {
  const nameLabel = intl.get('mail_senders.name');
  const emailLabel = intl.get('email');
  const initialValues = {
    name: sender?.name ?? '',
    email: sender?.email ?? '',
  };
  const validationSchema = Yup.object({
    name: Yup.string().trim().required().max(100).label(nameLabel),
    ...(!sender && {
      email: Yup.string().trim().required().email().max(254).label(emailLabel),
    }),
  });

  /**
   * Dispatches the allowed fields and leaves the pending state to the settings mutation.
   */
  function save(
    values: SenderFormValues,
    { setSubmitting }: FormikHelpers<SenderFormValues>,
  ) {
    const name = values.name.trim();
    if (sender) {
      actions.submit({ type: 'edit', id: sender.id, name });
    } else {
      actions.submit({ type: 'add', name, email: values.email.trim() });
    }
    setSubmitting(false);
  }

  /**
   * Replaces the verification hint with the email error when validation fails.
   */
  function renderForm({ errors, touched }: FormikProps<SenderFormValues>) {
    const emailError = touched.email && errors.email;
    return (
      <Form noValidate>
        <DialogBody>
          <FFormGroup name="name" label={nameLabel} labelFor="mail-sender-name">
            <FInputGroup
              id="mail-sender-name"
              name="name"
              required
              autoFocus
              maxLength={100}
              data-testId="mail-sender-name"
            />
          </FFormGroup>
          <FFormGroup
            name="email"
            label={emailLabel}
            labelFor="mail-sender-email"
            helperText={
              !sender && (emailError || intl.get('mail_senders.code_hint'))
            }
          >
            <FInputGroup
              id="mail-sender-email"
              name="email"
              type="email"
              dir="ltr"
              required
              disabled={!!sender}
              maxLength={254}
              placeholder="billing@example.com"
              data-testId="mail-sender-email"
            />
          </FFormGroup>
        </DialogBody>
        <DialogFooter
          actions={
            <>
              <Button
                type="button"
                onClick={actions.close}
                disabled={actions.busy}
              >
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
      </Form>
    );
  }

  return (
    <Dialog
      isOpen
      onClose={actions.close}
      style={{ maxWidth: '95vw' }}
      title={intl.get(sender ? 'mail_senders.edit' : 'mail_senders.new')}
    >
      <Formik<SenderFormValues>
        initialValues={initialValues}
        validationSchema={validationSchema}
        onSubmit={save}
      >
        {renderForm}
      </Formik>
    </Dialog>
  );
}

interface VerifyEmailProps {
  actions: MailActions;
  sender: MailSender;
  sentAt?: number;
}

interface VerifyEmailFormValues {
  code: string;
}

/**
 * Confirms inbox ownership and lets users request a fresh six-digit code.
 */
export function VerifyEmailDialog({
  actions,
  sender,
  sentAt,
}: VerifyEmailProps) {
  const codeLabel = intl.get('mail_senders.code');
  const validationSchema = Yup.object({
    code: Yup.string()
      .required()
      .matches(/^[0-9]{6}$/, intl.get('mail_senders.code_format'))
      .label(codeLabel),
  });

  /**
   * Submits the code as a string to preserve leading zeros.
   */
  function confirm(
    { code }: VerifyEmailFormValues,
    { setSubmitting }: FormikHelpers<VerifyEmailFormValues>,
  ) {
    actions.submit({ type: 'verifyEmail', id: sender.id, code });
    setSubmitting(false);
  }

  return (
    <Dialog
      isOpen
      title={intl.get('mail_senders.verify_email')}
      onClose={actions.close}
      style={{ maxWidth: '95vw' }}
    >
      <Formik<VerifyEmailFormValues>
        initialValues={{ code: '' }}
        validationSchema={validationSchema}
        onSubmit={confirm}
      >
        <Form noValidate>
          <DialogBody>
            <p className={Classes.TEXT_MUTED}>
              {intl.get('mail_senders.check_inbox', { email: sender.email })}
            </p>
            <FFormGroup
              name="code"
              label={codeLabel}
              labelFor="mail-sender-code"
            >
              <FInputGroup
                id="mail-sender-code"
                name="code"
                required
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                dir="ltr"
                placeholder="123456"
                data-testId="mail-sender-code"
              />
            </FFormGroup>
            <ResendCodeButton
              actions={actions}
              sender={sender}
              sentAt={sentAt}
            />
          </DialogBody>
          <DialogFooter
            actions={
              <>
                <Button
                  type="button"
                  onClick={actions.close}
                  disabled={actions.busy}
                >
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
        </Form>
      </Formik>
    </Dialog>
  );
}

/**
 * Updates the resend countdown without re-rendering the verification form.
 */
function ResendCodeButton({ actions, sender, sentAt }: VerifyEmailProps) {
  const [now, setNow] = useState(Date.now);
  const seconds = sentAt
    ? Math.max(0, Math.ceil((sentAt + 60000 - now) / 1000))
    : 0;

  /**
   * Counts down from the last successful code request while the dialog is open.
   */
  function scheduleTick() {
    if (!seconds) return;
    /**
     * Recomputes the remaining time using wall clock time after an inactive tab resumes.
     */
    function tick() {
      setNow(Date.now());
    }
    const timeout = window.setTimeout(tick, 1000);
    /**
     * Cancels the pending timer on close or when a new code arrives.
     */
    return function cancelTick() {
      window.clearTimeout(timeout);
    };
  }
  useEffect(scheduleTick, [seconds]);

  /**
   * Asks the server to send a replacement code to the saved address.
   */
  function resend() {
    actions.submit({ type: 'resend', id: sender.id });
  }

  return (
    <Button
      type="button"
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
  );
}
