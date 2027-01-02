import { Alert, Button, Intent, Tag } from '@blueprintjs/core';
import { Form, Formik } from 'formik';
import { useState } from 'react';
import intl from 'react-intl-universal';
import styles from './DocumentInbox.module.scss';
import type { DocumentInboxDto, InboxSettingsAction } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import { FInputGroup } from '@/components/Forms';
import { useInboxChange } from '@/hooks/query/attachments/inbox';

/** Explain and verify the exact sender address before enabling automatic sharing. */
function AutomaticFiling({ inbox }: { inbox: DocumentInboxDto }) {
  const [sent, setSent] = useState(false);
  const change = useInboxChange();

  /** Request a short-lived code from the signed-in user's account mailbox. */
  function send() {
    change.mutate(
      { action: 'verification' },
      {
        /** Reveal the code field only after the server has sent a message. */
        onSuccess: () => setSent(true),
      },
    );
  }

  /** Confirm a new code without persisting it in a URL or browser storage. */
  function verify({ code }: { code: string }) {
    change.mutate(
      { action: 'verify', code },
      {
        /** Remove the used challenge after automatic filing has been confirmed. */
        onSuccess: () => {
          setSent(false);
          AppToaster.show({
            intent: Intent.SUCCESS,
            message: intl.get('inbox.enabled_auto'),
          });
        },
      },
    );
  }

  /** Return to manual review, including for any queued attachments. */
  function manual() {
    change.mutate({ action: 'manual' });
  }

  const eligible = inbox.enabled && inbox.allowAutomatic;
  return (
    <section>
      <h3>
        {intl.get('inbox.auto_heading')}
        <Tag
          minimal
          intent={eligible && inbox.automatic ? Intent.SUCCESS : Intent.NONE}
        >
          {intl.get(eligible && inbox.automatic ? 'inbox.on' : 'inbox.off')}
        </Tag>
      </h3>
      <p>{intl.get('inbox.auto_help', { email: inbox.accountEmail })}</p>
      {inbox.automatic ? (
        <Button
          onClick={manual}
          loading={change.isPending}
          text={intl.get('inbox.manual')}
        />
      ) : !eligible ? (
        <small>
          {intl.get(
            inbox.enabled ? 'inbox.auto_unavailable' : 'inbox.enable_first',
          )}
        </small>
      ) : !sent ? (
        <Button
          onClick={send}
          loading={change.isPending}
          text={intl.get('inbox.send_code')}
        />
      ) : (
        <Formik initialValues={{ code: '' }} onSubmit={verify}>
          <Form className={styles.verification}>
            <label htmlFor="document-inbox-code">
              {intl.get('inbox.code_sent', { email: inbox.accountEmail })}
            </label>
            <div className={styles.inline}>
              <FInputGroup
                id="document-inbox-code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                pattern="[0-9]{6}"
                placeholder="000000"
              />
              <Button
                type="submit"
                intent={Intent.PRIMARY}
                loading={
                  change.isPending && change.variables?.action === 'verify'
                }
                disabled={change.isPending}
                text={intl.get('inbox.verify')}
              />
              <Button
                type="button"
                minimal
                disabled={change.isPending}
                onClick={send}
                text={intl.get('inbox.resend')}
              />
            </div>
          </Form>
        </Formik>
      )}
      {change.isError && (
        <p role="alert">
          {intl.get(
            change.variables?.action === 'verify'
              ? 'inbox.invalid_code'
              : change.variables?.action === 'verification'
                ? 'inbox.send_error'
                : 'inbox.error',
          )}
        </p>
      )}
    </section>
  );
}

/** Let the owner replace or suspend their address independently of reviewing earlier deliveries. */
export function InboxSettings({
  inbox,
  onBack,
}: {
  inbox: DocumentInboxDto;
  onBack: () => void;
}) {
  const [confirm, setConfirm] = useState<InboxSettingsAction>();
  const change = useInboxChange();

  /** Explain the immediate effect of replacing the existing address. */
  function rotate() {
    setConfirm('rotate');
  }

  /** Confirm that future deliveries will be ignored before suspending intake. */
  function disable() {
    setConfirm('disable');
  }

  /** Cancel a destructive change and retain the current address. */
  function cancel() {
    setConfirm(undefined);
  }

  /** Resume receipt with the same address. */
  function enable() {
    change.mutate({ action: 'enable' });
  }

  /** Change only the selected setting and refresh the address from the server. */
  function apply() {
    if (!confirm) return;
    change.mutate(
      { action: confirm },
      {
        /** Refresh the visible settings and acknowledge the new route. */
        onSuccess: () => {
          if (confirm === 'rotate')
            AppToaster.show({
              intent: Intent.SUCCESS,
              message: intl.get('inbox.rotated'),
            });
        },
        onSettled: cancel,
      },
    );
  }

  return (
    <div className={styles.settings}>
      <section>
        <h3>{intl.get('inbox.address')}</h3>
        {inbox.address && (
          <bdi className={styles.mailbox} dir="ltr">
            {inbox.address}
          </bdi>
        )}
        <p>{intl.get('inbox.address_help')}</p>
        <div className={styles.inline}>
          <Button
            onClick={rotate}
            disabled={!inbox.receiving || change.isPending}
            text={intl.get('inbox.rotate')}
          />
          {inbox.enabled ? (
            <Button
              minimal
              intent={Intent.DANGER}
              disabled={change.isPending}
              onClick={disable}
              text={intl.get('inbox.disable')}
            />
          ) : (
            <Button
              intent={Intent.PRIMARY}
              disabled={!inbox.receiving}
              loading={change.isPending}
              onClick={enable}
              text={intl.get('inbox.enable')}
            />
          )}
        </div>
        {change.isError && <p role="alert">{intl.get('inbox.error')}</p>}
      </section>
      {(inbox.allowAutomatic || inbox.automatic) && (
        <AutomaticFiling inbox={inbox} />
      )}
      <div className={styles.actions}>
        <Button onClick={onBack} text={intl.get('inbox.back')} />
      </div>
      <Alert
        isOpen={Boolean(confirm)}
        intent={Intent.DANGER}
        loading={change.isPending}
        cancelButtonText={intl.get('cancel')}
        confirmButtonText={intl.get(
          confirm === 'rotate' ? 'inbox.rotate' : 'inbox.disable',
        )}
        onConfirm={apply}
        onCancel={cancel}
      >
        {intl.get(
          confirm === 'rotate'
            ? 'inbox.confirm_rotate'
            : 'inbox.confirm_disable',
        )}
      </Alert>
    </div>
  );
}
