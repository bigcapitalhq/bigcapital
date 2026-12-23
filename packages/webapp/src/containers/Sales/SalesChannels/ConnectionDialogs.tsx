import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  FormGroup,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import type { ChannelDialogProps } from './SalesChannelsPage';
import type { FormEvent, ChangeEvent } from 'react';

interface FooterProps extends Pick<ChannelDialogProps, 'busy' | 'close'> {
  label: string;
  disabled?: boolean;
}

/** Keeps cancellation and save buttons consistent across channel forms. */
export function ChannelFooter({ busy, close, label, disabled }: FooterProps) {
  return (
    <DialogFooter
      actions={
        <>
          <Button type="button" onClick={close} disabled={busy}>
            {intl.get('cancel')}
          </Button>
          <Button
            type="submit"
            loading={busy}
            disabled={disabled}
            intent={Intent.PRIMARY}
            data-testId="channel-submit"
          >
            {label}
          </Button>
        </>
      }
    />
  );
}

/** Starts read-only WooCommerce approval or sends credentials directly from the connection form. */
export function ConnectionDialog({
  channel,
  submit,
  ...footer
}: ChannelDialogProps) {
  const [version] = useState(channel.version);
  const [manual, setManual] = useState(false);
  const authorize = channel.authorizationAvailable && !manual;
  const defaultName = channel.name || 'WooCommerce';

  /** Changes connection methods while retaining the store name and URL. */
  function toggleMethod() {
    setManual(!manual);
  }

  /** Reads credentials only at submission, keeping them out of shared application state. */
  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const store = {
      version,
      name: String(form.get('name')).trim() || defaultName,
      storeUrl: String(form.get('storeUrl')).trim(),
    };
    if (authorize) {
      submit({ type: 'authorize', ...store });
      return;
    }
    submit({
      type: 'connect',
      ...store,
      consumerKey: String(form.get('consumerKey')).trim(),
      consumerSecret: String(form.get('consumerSecret')).trim(),
    });
  }
  return (
    <Dialog
      isOpen
      onClose={footer.close}
      title={intl.get(
        channel.storeUrl
          ? 'sales_channels.reconnect'
          : 'sales_channels.connect',
      )}
      className={styles.dialog}
    >
      <form onSubmit={connect} autoComplete="off">
        <DialogBody>
          <FormGroup
            label={intl.get('sales_channels.name')}
            labelFor="channel-name"
          >
            <InputGroup
              id="channel-name"
              name="name"
              defaultValue={defaultName}
              placeholder={defaultName}
              maxLength={100}
            />
          </FormGroup>
          <FormGroup
            label={intl.get('sales_channels.url')}
            labelFor="channel-url"
          >
            <InputGroup
              id="channel-url"
              name="storeUrl"
              dir="ltr"
              type="url"
              maxLength={1024}
              defaultValue={channel.storeUrl}
              required
              readOnly={!!channel.storeUrl}
              placeholder="https://shop.example.com"
            />
          </FormGroup>
          {authorize ? (
            <p>{intl.get('sales_channels.authorization_hint')}</p>
          ) : (
            <>
              {!channel.authorizationAvailable && (
                <p>{intl.get('sales_channels.authorization_unavailable')}</p>
              )}
              <p>{intl.get('sales_channels.key_hint')}</p>
              <FormGroup
                label={intl.get('sales_channels.key')}
                labelFor="channel-key"
              >
                <InputGroup
                  id="channel-key"
                  name="consumerKey"
                  pattern="ck_[a-fA-F0-9]{40}"
                  dir="ltr"
                  type="password"
                  autoComplete="new-password"
                  required
                  placeholder="ck_…"
                />
              </FormGroup>
              <FormGroup
                label={intl.get('sales_channels.secret')}
                labelFor="channel-secret"
              >
                <InputGroup
                  id="channel-secret"
                  name="consumerSecret"
                  pattern="cs_[a-fA-F0-9]{40}"
                  dir="ltr"
                  type="password"
                  autoComplete="new-password"
                  required
                  placeholder="cs_…"
                />
              </FormGroup>
            </>
          )}
          {channel.authorizationAvailable && (
            <Button
              type="button"
              minimal
              intent={Intent.PRIMARY}
              disabled={footer.busy}
              onClick={toggleMethod}
              data-testId="channel-switch-method"
            >
              {intl.get(
                authorize
                  ? 'sales_channels.use_keys'
                  : 'sales_channels.use_authorization',
              )}
            </Button>
          )}
        </DialogBody>
        <ChannelFooter
          {...footer}
          label={intl.get(
            authorize ? 'sales_channels.authorize' : 'sales_channels.verify',
          )}
        />
      </form>
    </Dialog>
  );
}

/** Returns the calendar date in UTC, without local time offsets. */
function utcDay(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/** Returns an ISO calendar date or an empty value if the browser cannot resolve the workspace zone. */
function calendarDay(timeZone: string) {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(Date.now());
  } catch {
    return '';
  }
}

/** Limits previews to 31 calendar days in the workspace for Shopify and UTC for WooCommerce. */
export function PreviewDialog({
  channel,
  submit,
  close,
  busy,
}: ChannelDialogProps) {
  const shopify = channel.provider === 'shopify';
  const timeZone = shopify && channel.timezone ? channel.timezone : 'UTC';
  const today = shopify ? calendarDay(timeZone) : utcDay(Date.now());
  const [from, setFrom] = useState(
    shopify && today ? utcDay(Date.parse(today) - 6 * 86400000) : today,
  );
  if (!today) {
    return (
      <Alert isOpen confirmButtonText={intl.get('close')} onClose={close}>
        {intl.get('sales_channels.shopify.invalid_zone', { timeZone })}
      </Alert>
    );
  }
  const max = from ? utcDay(Date.parse(from) + 30 * 86400000) : today;
  /** Recomputes the allowable end date when a different range is selected. */
  function updateStart(event: ChangeEvent<HTMLInputElement>) {
    setFrom(event.currentTarget.value);
  }
  /** Requests a preview with no accounting effects. */
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    submit({
      type: 'preview',
      fromDate: from,
      toDate: String(form.get('toDate')),
    });
  }
  return (
    <Dialog
      isOpen
      title={intl.get('sales_channels.preview')}
      onClose={close}
      className={styles.dialog}
    >
      <form onSubmit={preview}>
        <DialogBody>
          {shopify ? (
            <>
              <p>
                {intl.get('sales_channels.shopify.range_hint', { timeZone })}
              </p>
              <p>{intl.get('sales_channels.shopify.coverage')}</p>
            </>
          ) : (
            <p>{intl.get('sales_channels.range_hint')}</p>
          )}
          <div className={styles.fields}>
            <FormGroup
              label={intl.get('sales_channels.from')}
              labelFor="channel-from"
            >
              <InputGroup
                id="channel-from"
                type="date"
                max={today}
                value={from}
                onChange={updateStart}
                required
              />
            </FormGroup>
            <FormGroup
              label={intl.get('sales_channels.to')}
              labelFor="channel-to"
            >
              <InputGroup
                id="channel-to"
                name="toDate"
                type="date"
                min={from}
                max={max < today ? max : today}
                defaultValue={today}
                required
              />
            </FormGroup>
          </div>
        </DialogBody>
        <ChannelFooter
          busy={busy}
          close={close}
          label={intl.get('sales_channels.preview')}
        />
      </form>
    </Dialog>
  );
}

/** Explains what happens to keys and posted transactions before disconnecting. */
export function DisconnectDialog({
  channel,
  submit,
  close,
  busy,
}: ChannelDialogProps) {
  const [version] = useState(channel.version);
  /** Removes local credentials for the reviewed connection version. */
  function disconnect() {
    submit({
      type: 'status',
      status: 'disconnected',
      version,
    });
  }
  return (
    <Alert
      isOpen
      onCancel={close}
      onConfirm={disconnect}
      loading={busy}
      intent={Intent.DANGER}
      cancelButtonText={intl.get('cancel')}
      confirmButtonText={intl.get('sales_channels.disconnect')}
    >
      {intl.get(
        channel.provider === 'shopify'
          ? 'sales_channels.shopify.disconnect_hint'
          : 'sales_channels.disconnect_hint',
        { store: channel.name },
      )}
    </Alert>
  );
}
