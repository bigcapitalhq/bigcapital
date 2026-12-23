import { Dialog, DialogBody } from '@blueprintjs/core';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import styles from './ShopifyConnectionDialog.module.scss';
import type { ChannelDialogProps } from '@/containers/Sales/SalesChannels/SalesChannelsPage';
import type { FormEvent } from 'react';
import { ChannelFooter } from '@/containers/Sales/SalesChannels/ConnectionDialogs';
import shared from '@/containers/Sales/SalesChannels/SalesChannels.module.scss';
import { useCurrentOrganizationName } from '@/hooks/query/organization';

const appListing = /^https:\/\/apps\.shopify\.com\/[a-z0-9-]+\/?$/;

/** Keeps the code in this dialog and verifies the approved shop before connecting it. */
export function ShopifyConnectionDialog({
  channel,
  submit,
  busy,
  close,
}: ChannelDialogProps) {
  const workspace = useCurrentOrganizationName();
  const [version] = useState(channel.version);
  const [code, setCode] = useState('');
  const [shop, setShop] = useState('');
  const [expired, setExpired] = useState(false);

  useEffect(
    /** Clear the local copy when its ten-minute pairing window ends. */
    function expirePairing() {
      if (!code) return;
      const timer = window.setTimeout(
        /** Require a new code and a fresh review even if the shop was verified. */
        function resetApproval() {
          setCode('');
          setShop('');
          setExpired(true);
        },
        10 * 60 * 1000,
      );
      /** Stop the expiry timer on close or replacement. */
      return () => window.clearTimeout(timer);
    },
    [code],
  );

  /** Advances only after the merchant requests, verifies and confirms the pairing. */
  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code) {
      setExpired(false);
      // A previous verification may have completed after the code expired.
      setShop('');
      submit({ type: 'pair', version, showCode: setCode });
    } else if (!shop) {
      submit({ type: 'check', version, code, showShop: setShop });
    } else {
      submit({ type: 'connect', version, code });
    }
  }

  return (
    <Dialog
      isOpen
      onClose={close}
      title={intl.get('sales_channels.shopify.connect')}
      className={shared.dialog}
    >
      <form onSubmit={advance}>
        <DialogBody>
          <div className={styles.pairing}>
            {workspace && (
              <strong>
                {intl.get('sales_channels.shopify.workspace', { workspace })}
              </strong>
            )}
            {shop && code ? (
              <>
                <bdi dir="ltr">{shop}</bdi>
                <p>{intl.get('sales_channels.shopify.confirm')}</p>
              </>
            ) : code ? (
              <>
                <p>{intl.get('sales_channels.shopify.instructions')}</p>
                <code dir="ltr">{code}</code>
                <p>{intl.get('sales_channels.shopify.expiry')}</p>
                {channel.installationUrl &&
                  appListing.test(channel.installationUrl) && (
                    <a
                      href={channel.installationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {intl.get('sales_channels.shopify.install')}
                    </a>
                  )}
              </>
            ) : (
              <>
                {expired && (
                  <p role="alert">
                    {intl.get('sales_channels.shopify.expired')}
                  </p>
                )}
                <p>{intl.get('sales_channels.shopify.pair_hint')}</p>
                {channel.storeUrl && <bdi>{channel.storeUrl}</bdi>}
              </>
            )}
          </div>
        </DialogBody>
        <ChannelFooter
          busy={busy}
          close={close}
          label={intl.get(
            !code
              ? 'sales_channels.shopify.get_code'
              : !shop
                ? 'sales_channels.shopify.check'
                : 'sales_channels.shopify.finish',
          )}
        />
      </form>
    </Dialog>
  );
}
