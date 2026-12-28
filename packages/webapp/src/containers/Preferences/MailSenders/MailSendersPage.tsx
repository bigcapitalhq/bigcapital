import {
  Alert,
  Button,
  Callout,
  Classes,
  Intent,
  Spinner,
  Tooltip,
} from '@blueprintjs/core';
import {
  EnvelopeIcon,
  PlusIcon,
  TriangleExclamationIcon,
} from '@blueprintjs/icons/next';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { Redirect } from 'react-router-dom';
import { DomainCard } from './DomainCard';
import { DomainDialog } from './DomainDialog';
import styles from './MailSenders.module.scss';
import { SenderDialog, VerifyEmailDialog } from './SenderDialog';
import type {
  MailDomain,
  MailSender,
  MailSenderAction,
} from '@/hooks/query/mail-senders/queries';
import type { ApiError } from 'openapi-typescript-fetch';
import { AppToaster, Group, Stack } from '@/components';
import { AbilitySubject, PreferencesAbility } from '@/constants/abilityOption';
import { CLASSES } from '@/constants/classes';
import { useMailSenders } from '@/hooks/query/mail-senders/queries';
import {
  useAuthOrganizationId,
  useChangePreferencesPageTitle,
} from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

type Modal =
  | { type: 'sender'; sender?: MailSender }
  | { type: 'verifyEmail'; sender: MailSender; sentAt?: number }
  | { type: 'dns'; id: number }
  | { type: 'remove' | 'disconnect'; id: number; message: string };

export interface MailActions {
  busy: boolean;
  pending?: MailSenderAction;
  open: (modal: Modal) => void;
  close: () => void;
  submit: (action: MailSenderAction) => void;
}

/**
 * Maps SDK errors to an actionable message without surfacing raw network errors.
 */
function errorMessage(error: Error, action: MailSenderAction): string {
  const { status, data } = error as ApiError;
  if (status === 409 && (action.type === 'add' || action.type === 'connect')) {
    return intl.get(
      action.type === 'add'
        ? 'mail_senders.duplicate'
        : 'mail_senders.conflict',
    );
  }
  if (status === 429) return intl.get('mail_senders.rate_limit');
  if (status === 503) return intl.get('mail_senders.disabled');
  const message = data?.errors?.[0]?.message ?? data?.message;
  if (status && (status < 500 || status === 502) && typeof message === 'string')
    return message;
  return intl.get('mail_senders.error');
}

/**
 * Keeps settings and open dialogs isolated to an authorized organization.
 */
export default function MailSendersPage() {
  const ability = useAbilityContext();
  const organizationId = useAuthOrganizationId();
  if (!ability.can(PreferencesAbility.Mutate, AbilitySubject.Preferences)) {
    return <Redirect to="/preferences/general" />;
  }
  return <MailSenders key={organizationId} />;
}

/**
 * Groups senders by domain and coordinates mailbox and DNS verification.
 */
function MailSenders() {
  const changeTitle = useChangePreferencesPageTitle();
  const { settings, update } = useMailSenders();
  const [modal, open] = useState<Modal | null>(null);

  /**
   * Keeps the preferences heading in sync with the selected section.
   */
  function setPageTitle() {
    changeTitle(intl.get('mail_senders.title'));
  }
  useEffect(setPageTitle, [changeTitle]);

  /**
   * Returns to the list without interrupting a pending change.
   */
  function close() {
    if (!update.isPending) open(null);
  }

  /**
   * Finds the newly saved address even when SMTP failed after the insert.
   */
  function verifyAddress(
    domains: MailDomain[],
    email: string,
    sentAt?: number,
  ) {
    for (const domain of domains) {
      for (const sender of domain.senders) {
        if (
          sender.email.toLowerCase() === email.toLowerCase() &&
          !sender.verified
        ) {
          open({ type: 'verifyEmail', sender, sentAt });
          return;
        }
      }
    }
    open(null);
  }

  /**
   * Advances to the next setup step only when the server accepts the change.
   */
  function submit(action: MailSenderAction) {
    if (update.isPending) return;
    update.mutate(action, {
      /**
       * Refreshes changes that may have committed before a provider failed.
       */
      async onError(error) {
        AppToaster.show({
          intent: Intent.DANGER,
          message: errorMessage(error, action),
        });
        const { data } = await settings.refetch();
        if (
          action.type === 'add' &&
          (error as ApiError).status === 502 &&
          data
        ) {
          verifyAddress(data.domains, action.email);
        }
      },
      /**
       * Shows the newly created sender or DNS records from the returned settings.
       */
      onSuccess(data) {
        if (action.type === 'add') {
          verifyAddress(data.domains, action.email, Date.now());
        } else if (action.type === 'resend' && modal?.type === 'verifyEmail') {
          open({ ...modal, sentAt: Date.now() });
          AppToaster.show({
            intent: Intent.SUCCESS,
            message: intl.get('mail_senders.sent'),
          });
        } else if (action.type === 'connect') {
          open({ type: 'dns', id: action.id });
        } else if (action.type === 'verify' || action.type === 'refresh') {
          AppToaster.show({
            intent: Intent.SUCCESS,
            message: intl.get(
              action.type === 'verify'
                ? 'mail_senders.requested'
                : 'mail_senders.refreshed',
            ),
          });
        } else {
          open(null);
        }
      },
    });
  }

  /**
   * Retries the initial settings request.
   */
  function retry() {
    void settings.refetch();
  }

  /**
   * Opens a blank sender form.
   */
  function addSender() {
    open({ type: 'sender' });
  }

  if (settings.isPending) return <Spinner size={28} />;
  if (!settings.data) {
    return (
      <Callout intent={Intent.DANGER}>
        {intl.get('mail_senders.load_error')}{' '}
        <Button small loading={settings.isFetching} onClick={retry}>
          {intl.get('mail_senders.retry')}
        </Button>
      </Callout>
    );
  }
  const { domains, enabled, fallbackEmail } = settings.data;
  const actions = {
    open,
    close,
    submit,
    busy: update.isPending || !enabled,
    pending: update.isPending ? update.variables : undefined,
  };
  const addSenderHint = actions.busy
    ? intl.get(
        enabled ? 'mail_senders.update_pending' : 'mail_senders.disabled',
      )
    : undefined;

  /**
   * Identifies the default sender that can currently send on a verified domain.
   */
  function activePrimary() {
    for (const domain of domains) {
      if (domain.status === 'verified') {
        for (const sender of domain.senders) {
          if (sender.primary && sender.verified) return sender.email;
        }
      }
    }
  }
  const primaryEmail = activePrimary();

  /**
   * Renders one domain with only its associated sender addresses.
   */
  function renderDomain(domain: MailDomain) {
    return <DomainCard key={domain.id} domain={domain} actions={actions} />;
  }

  /**
   * Identifies the selected domain after each verification or refresh.
   */
  function isSelected(domain: MailDomain) {
    return modal?.type === 'dns' && domain.id === modal.id;
  }
  const selected = domains.find(isSelected);

  /**
   * Applies the user's confirmed destructive action.
   */
  function confirm() {
    if (modal?.type === 'remove' || modal?.type === 'disconnect') {
      submit({ type: modal.type, id: modal.id });
    }
  }

  return (
    <div className={CLASSES.PREFERENCES_PAGE_INSIDE_CONTENT}>
      <Stack data-testId="mail-senders" className={styles.page} spacing={16}>
        <Group position="apart" spacing={12}>
          <Stack spacing={6}>
            <h3>{intl.get('mail_senders.heading')}</h3>
            <div className={Classes.TEXT_MUTED}>
              {intl.get('mail_senders.description')}
            </div>
          </Stack>
          <Tooltip
            disabled={!actions.busy}
            content={<span role="tooltip">{addSenderHint}</span>}
          >
            <span aria-description={addSenderHint}>
              <Button
                icon={<PlusIcon />}
                intent={Intent.PRIMARY}
                disabled={actions.busy}
                onClick={addSender}
                data-testId="mail-sender-add"
              >
                {intl.get('mail_senders.new')}
              </Button>
            </span>
          </Tooltip>
        </Group>
        {!enabled && (
          <Callout intent={Intent.WARNING}>
            {intl.get('mail_senders.disabled')}
          </Callout>
        )}
        {enabled && (
          <Callout icon={<EnvelopeIcon />}>
            {primaryEmail
              ? intl.get('mail_senders.active', { email: primaryEmail })
              : intl.get('mail_senders.fallback', {
                  email:
                    fallbackEmail || intl.get('mail_senders.fallback_default'),
                })}
          </Callout>
        )}
        {domains.map(renderDomain)}
      </Stack>
      {modal?.type === 'sender' && (
        <SenderDialog sender={modal.sender} actions={actions} />
      )}
      {modal?.type === 'verifyEmail' && (
        <VerifyEmailDialog
          key={modal.sentAt}
          sender={modal.sender}
          sentAt={modal.sentAt}
          actions={actions}
        />
      )}
      {selected && <DomainDialog domain={selected} actions={actions} />}
      {(modal?.type === 'remove' || modal?.type === 'disconnect') && (
        <Alert
          isOpen
          icon={<TriangleExclamationIcon />}
          intent={Intent.DANGER}
          loading={update.isPending}
          confirmButtonText={intl.get('mail_senders.' + modal.type)}
          cancelButtonText={intl.get('cancel')}
          onCancel={close}
          onConfirm={confirm}
        >
          <p>{modal.message}</p>
        </Alert>
      )}
    </div>
  );
}
