import {
  Classes,
  Dialog,
  DialogBody,
  FormGroup,
  InputGroup,
} from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import type { ChannelDialogProps } from '@/containers/Sales/SalesChannels/SalesChannelsPage';
import type { FormEvent } from 'react';
import { ChannelFooter } from '@/containers/Sales/SalesChannels/ConnectionDialogs';
import styles from '@/containers/Sales/SalesChannels/SalesChannels.module.scss';

/**
 * Starts approval for order reads, webhook management and optional stock updates.
 */
export function WooCommerceConnectionDialog({
  channel,
  submit,
  ...footer
}: ChannelDialogProps<
  | 'id'
  | 'name'
  | 'storeUrl'
  | 'version'
  | 'authorizationAvailable'
  | 'suggestedStoreUrl'
>) {
  const [version] = useState(channel.version);
  const defaultName = channel.name || 'WooCommerce';

  /**
   * Sends only the store identity to Bigcapital before redirecting to WooCommerce.
   */
  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!channel.authorizationAvailable) return;
    const form = new FormData(event.currentTarget);
    submit({
      type: 'authorize',
      channelId: channel.id,
      version,
      name: String(form.get('name')).trim() || defaultName,
      storeUrl: String(form.get('storeUrl')).trim(),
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
      <form onSubmit={connect}>
        <DialogBody>
          <FormGroup
            label={intl.get('sales_channels.url')}
            labelFor="channel-url"
          >
            <InputGroup
              id="channel-url"
              name="storeUrl"
              size="large"
              dir="ltr"
              type="url"
              maxLength={1024}
              defaultValue={channel.storeUrl}
              required
              autoFocus={!channel.storeUrl}
              readOnly={!!channel.storeUrl}
              placeholder={
                channel.suggestedStoreUrl || 'https://shop.example.com'
              }
            />
          </FormGroup>
          <FormGroup
            label={intl.get('sales_channels.name')}
            labelFor="channel-name"
          >
            <InputGroup
              id="channel-name"
              name="name"
              size="large"
              defaultValue={channel.name}
              placeholder={defaultName}
              maxLength={100}
            />
          </FormGroup>
          <p className={Classes.TEXT_MUTED}>
            {intl.get('sales_channels.authorization_hint')}
          </p>
        </DialogBody>
        <ChannelFooter
          {...footer}
          label={intl.get('sales_channels.authorize')}
          disabled={!channel.authorizationAvailable}
        />
      </form>
    </Dialog>
  );
}
