import {
  Button,
  Dialog,
  DialogBody,
  FormGroup,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import type { ChannelDialogProps } from '@/containers/Sales/SalesChannels/SalesChannelsPage';
import type { FormEvent } from 'react';
import { ChannelFooter } from '@/containers/Sales/SalesChannels/ConnectionDialogs';
import styles from '@/containers/Sales/SalesChannels/SalesChannels.module.scss';

/** Starts read-only WooCommerce approval or sends credentials directly from the connection form. */
export function WooCommerceConnectionDialog({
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
          : 'sales_channels.woocommerce.connect',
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
