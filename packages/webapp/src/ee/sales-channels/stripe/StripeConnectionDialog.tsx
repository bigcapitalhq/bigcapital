import { Dialog, DialogBody, FormGroup, InputGroup } from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import type { ChannelDialogProps } from '@/containers/Sales/SalesChannels/SalesChannelsPage';
import type { FormEvent } from 'react';
import { ChannelFooter } from '@/containers/Sales/SalesChannels/ConnectionDialogs';
import styles from '@/containers/Sales/SalesChannels/SalesChannels.module.scss';
import { useCurrentOrganizationName } from '@/hooks/query/organization';

/** Collects a restricted Stripe key for the reviewed workspace and connection version. */
export function StripeConnectionDialog({
  channel,
  submit,
  ...footer
}: ChannelDialogProps) {
  const [version] = useState(channel.version);
  const workspace = useCurrentOrganizationName();

  /** Clears the password field before sending the key without storing it in React state. */
  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const restrictedKey = String(new FormData(form).get('restrictedKey'));
    form.reset();
    submit({ type: 'connect', version, restrictedKey });
  }

  return (
    <Dialog
      isOpen
      onClose={footer.close}
      title={intl.get('sales_channels.stripe.connect')}
      className={styles.dialog}
    >
      <form onSubmit={connect} autoComplete="off">
        <DialogBody>
          {workspace && (
            <strong>
              <bdi>{workspace}</bdi>
            </strong>
          )}
          <p>{intl.get('sales_channels.stripe.account_hint')}</p>
          {channel.storeUrl && (
            <p>
              {intl.get('sales_channels.stripe.replace_hint', {
                store: channel.name,
              })}
            </p>
          )}
          <p>
            {intl.get('sales_channels.stripe.permissions')}{' '}
            <a
              href="https://dashboard.stripe.com/apikeys"
              target="_blank"
              rel="noopener noreferrer"
            >
              {intl.get('sales_channels.stripe.manage_keys')}
            </a>
          </p>
          <FormGroup
            label={intl.get('sales_channels.stripe.key')}
            labelFor="stripe-restricted-key"
            helperText={intl.get('sales_channels.stripe.key_hint')}
          >
            <InputGroup
              id="stripe-restricted-key"
              name="restrictedKey"
              dir="ltr"
              type="password"
              autoComplete="new-password"
              pattern="rk_(test|live)_[A-Za-z0-9]{16,255}"
              title={intl.get('sales_channels.stripe.key_hint')}
              disabled={footer.busy}
              required
            />
          </FormGroup>
        </DialogBody>
        <ChannelFooter {...footer} label={intl.get('sales_channels.verify')} />
      </form>
    </Dialog>
  );
}
