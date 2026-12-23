import {
  Button,
  Callout,
  Classes,
  Icon,
  Intent,
  Menu,
  MenuItem,
  Popover,
  Spinner,
  Tag,
} from '@blueprintjs/core';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { Link, useHistory, useLocation } from 'react-router-dom';
import {
  ConnectionDialog,
  PreviewDialog,
  DisconnectDialog,
} from './ConnectionDialogs';
import { MappingsDialog } from './MappingsDialog';
import { OrderDialog, OrderRegister } from './OrderRegister';
import styles from './SalesChannels.module.scss';
import { ShopifyConnectionDialog } from './ShopifyConnectionDialog';
import type {
  ChannelAction,
  ChannelProvider,
  ChannelRecord,
  SalesChannel,
} from '@/hooks/query/sales-channels/queries';
import type { ApiError } from 'openapi-typescript-fetch';
import { AppToaster, DashboardPageContent } from '@/components';
import { DRAWERS } from '@/constants/drawers';
import { index as InvoiceDetailDrawer } from '@/containers/Drawers/InvoiceDetailDrawer';
import { index as PaymentReceiveDetailDrawer } from '@/containers/Drawers/PaymentReceiveDetailDrawer';
import {
  AuthorizationOriginError,
  AuthorizationStorageError,
  consumeAuthorizationReturn,
} from '@/hooks/query/sales-channels/authorization';
import { useSalesChannel } from '@/hooks/query/sales-channels/queries';
import { useAuthOrganizationId } from '@/hooks/state/authentication';

type Panel = 'connect' | 'disconnect' | 'preview' | 'mappings' | ChannelRecord;
export interface ChannelDialogProps {
  channel: SalesChannel;
  busy: boolean;
  close: () => void;
  submit: (action: ChannelAction) => void;
}

/** Displays a safe server explanation or a localized fallback for network failures. */
function errorMessage(error: unknown) {
  if (error instanceof AuthorizationOriginError)
    return intl.get('sales_channels.authorization_origin', {
      origin: error.message,
    });
  if (error instanceof AuthorizationStorageError)
    return intl.get('sales_channels.authorization_storage');
  const { status, data } = error as ApiError;
  const message = data?.errors?.[0]?.message ?? data?.message;
  if (status && status < 500 && typeof message === 'string') return message;
  return intl.get('sales_channels.error');
}

/** Completes a store approval or cancellation only in the browser tab that started it. */
function useAuthorizationReturn(submit: ChannelDialogProps['submit']) {
  const history = useHistory();
  useEffect(
    /** Read the current location so remounts cannot submit a stale return URL. */
    function handleReturn() {
      if (!history.location.search) return;
      const result = consumeAuthorizationReturn(history);
      if (result === undefined) return;
      if (!result) {
        AppToaster.show({
          intent: Intent.WARNING,
          message: intl.get('sales_channels.authorization_invalid'),
        });
        return;
      }
      submit({ type: 'finish', ...result });
    },
    [history, submit],
  );
}

/** Isolates open forms and credentials when the user switches workspaces or providers. */
export default function SalesChannelsPage() {
  const organizationId = useAuthOrganizationId();
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const shopify =
    params.get('provider') === 'shopify' &&
    !params.getAll('woocommerce').includes('return');
  const provider = shopify ? 'shopify' : 'woocommerce';
  return (
    <DashboardPageContent>
      <nav
        className={styles.providers}
        aria-label={intl.get('sales_channels.title')}
      >
        <Link to="/sales-channels" aria-current={!shopify ? 'page' : undefined}>
          WooCommerce
        </Link>
        <Link
          to="/sales-channels?provider=shopify"
          aria-current={shopify ? 'page' : undefined}
        >
          Shopify
        </Link>
      </nav>
      <StorePanel key={organizationId + ':' + provider} provider={provider} />
    </DashboardPageContent>
  );
}

/** Shows the current store, setup controls and previously scanned orders. */
function StorePanel({ provider }: { provider: ChannelProvider }) {
  const { channel, busy, update } = useSalesChannel(provider);
  const [panel, setPanel] = useState<Panel | null>(null);

  /** Retries the register without reading from the remote store. */
  function retry() {
    void channel.refetch();
  }

  /** Opens the connection form for the first approval or a reconnection. */
  function connect() {
    setPanel('connect');
  }

  /** Confirms removal of the local credentials. */
  function disconnect() {
    setPanel('disconnect');
  }

  /** Opens the date picker for a fresh read-only scan. */
  function preview() {
    setPanel('preview');
  }

  /** Opens the accounting choices for discovered gateways and rates. */
  function mappings() {
    setPanel('mappings');
  }

  /** Keeps the active dialog mounted until the request finishes. */
  function close() {
    if (!busy) setPanel(null);
  }

  /** Applies one change and refreshes the register on a conflict. */
  async function submit(action: ChannelAction) {
    try {
      if (!(await update(action))) return;
      if (action.type === 'pair' || action.type === 'check') return;
      setPanel(null);
      if (action.type === 'authorize') return;
      if (action.type === 'finish') {
        AppToaster.show({
          intent: action.approved ? Intent.SUCCESS : Intent.NONE,
          message: intl.get(
            action.approved
              ? 'sales_channels.done.connect'
              : 'sales_channels.authorization_cancelled',
          ),
        });
        return;
      }
      const key =
        action.type === 'record'
          ? action.action
          : action.type === 'status'
            ? action.status
            : action.type;
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: intl.get('sales_channels.done.' + key),
      });
    } catch (error) {
      AppToaster.show({ intent: Intent.DANGER, message: errorMessage(error) });
      if ((error as ApiError).status === 409 || action.type === 'record') {
        setPanel(null);
        retry();
      }
    }
  }

  useAuthorizationReturn(submit);

  if (channel.isPending)
    return <Spinner size={30} className={styles.loading} />;
  if (!channel.data) {
    return (
      <Callout intent={Intent.DANGER} className={styles.loading}>
        {intl.get('sales_channels.load_error')}{' '}
        <Button small loading={channel.isFetching} onClick={retry}>
          {intl.get('sales_channels.retry')}
        </Button>
      </Callout>
    );
  }

  const store = { ...channel.data, provider };
  const shopify = provider === 'shopify';
  const connected = store.status === 'connected';
  const paused = store.status === 'paused';
  // Pairing again can invalidate the existing Shopify refresh token.
  const canConnect = !shopify || store.status === 'disconnected';
  const disabled = busy || !store.configured;
  const dialog = { channel: store, busy, close, submit };

  /** Changes the connection state without removing the stored credentials. */
  function togglePause() {
    void submit({
      type: 'status',
      version: store.version,
      status: paused ? 'connected' : 'paused',
    });
  }

  return (
    <section className={styles.page} data-testId="sales-channels">
      {!store.configured && (
        <Callout intent={Intent.WARNING}>
          {intl.get(
            shopify
              ? 'sales_channels.shopify.disabled'
              : 'sales_channels.disabled',
          )}
        </Callout>
      )}
      <header className={styles.header}>
        <div className={styles.brand} data-provider={provider}>
          <Icon icon="shop" size={24} />
        </div>
        <div className={styles.title}>
          <div className={styles.group}>
            <h2>{store.name || (shopify ? 'Shopify' : 'WooCommerce')}</h2>
            {store.storeUrl && (
              <Tag minimal intent={connected ? Intent.SUCCESS : Intent.NONE}>
                {intl.get('sales_channels.' + store.status)}
              </Tag>
            )}
          </div>
          {store.storeUrl ? (
            <div className={Classes.TEXT_MUTED}>
              <bdi>{store.storeUrl}</bdi>
              {store.lastSyncAt && (
                <>
                  {' '}
                  ·{' '}
                  {intl.get('sales_channels.last_preview', {
                    date: new Date(store.lastSyncAt).toLocaleString(
                      intl.getInitOptions().currentLocale,
                    ),
                  })}
                </>
              )}
            </div>
          ) : (
            <p className={Classes.TEXT_MUTED}>
              {intl.get(
                shopify
                  ? 'sales_channels.shopify.intro'
                  : 'sales_channels.intro',
              )}
            </p>
          )}
        </div>
        <div className={styles.group}>
          {connected && (
            <>
              <Button
                icon="settings"
                onClick={mappings}
                disabled={disabled}
                data-testId="channel-mappings"
              >
                {intl.get('sales_channels.mappings')}
              </Button>
              <Button
                icon="import"
                intent={Intent.PRIMARY}
                onClick={preview}
                disabled={disabled}
                data-testId="channel-preview"
              >
                {intl.get('sales_channels.preview')}
              </Button>
            </>
          )}
          {paused && (
            <Button
              icon="play"
              intent={Intent.PRIMARY}
              disabled={disabled}
              onClick={togglePause}
            >
              {intl.get('sales_channels.resume')}
            </Button>
          )}
          {store.status === 'disconnected' ? (
            <Button
              icon="link"
              intent={Intent.PRIMARY}
              onClick={connect}
              disabled={disabled}
              data-testId="channel-connect"
            >
              {intl.get(
                store.storeUrl
                  ? 'sales_channels.reconnect'
                  : shopify
                    ? 'sales_channels.shopify.connect'
                    : 'sales_channels.connect',
              )}
            </Button>
          ) : (
            <Popover
              placement="bottom-end"
              content={
                <Menu>
                  {!shopify && (
                    <MenuItem
                      icon="key"
                      onClick={connect}
                      text={intl.get('sales_channels.replace_keys')}
                      disabled={disabled}
                    />
                  )}
                  {connected && (
                    <MenuItem
                      icon="pause"
                      onClick={togglePause}
                      text={intl.get('sales_channels.pause')}
                    />
                  )}
                  <MenuItem
                    icon="unlink"
                    intent={Intent.DANGER}
                    onClick={disconnect}
                    text={intl.get('sales_channels.disconnect')}
                  />
                </Menu>
              }
            >
              <Button
                icon="more"
                aria-label={intl.get('sales_channels.settings')}
                disabled={busy}
                data-testId="channel-settings"
              />
            </Popover>
          )}
        </div>
      </header>
      {shopify && connected && (
        <Callout intent={Intent.PRIMARY}>
          {!store.canPost && (
            <strong>{intl.get('sales_channels.shopify.preview_only')} </strong>
          )}
          {intl.get('sales_channels.shopify.coverage')}
        </Callout>
      )}
      {paused && <Callout>{intl.get('sales_channels.pause_hint')}</Callout>}
      {connected &&
        store.canPost &&
        !store.mappings &&
        store.records.length > 0 && (
          <Callout intent={Intent.PRIMARY}>
            {intl.get('sales_channels.mapping_hint')}
          </Callout>
        )}
      {store.records.length > 0 ? (
        <OrderRegister channel={store} open={setPanel} />
      ) : (
        connected && (
          <div className={styles.empty}>
            <Icon
              icon="document-open"
              size={28}
              className={Classes.TEXT_MUTED}
            />
            <h3>
              {intl.get(
                store.lastSyncAt
                  ? 'sales_channels.no_orders'
                  : 'sales_channels.first_preview',
              )}
            </h3>
            <p className={Classes.TEXT_MUTED}>
              {intl.get('sales_channels.preview_hint')}
            </p>
            <Button onClick={preview} disabled={disabled}>
              {intl.get('sales_channels.choose_dates')}
            </Button>
          </div>
        )
      )}
      {panel === 'connect' &&
        canConnect &&
        (shopify ? (
          <ShopifyConnectionDialog {...dialog} />
        ) : (
          <ConnectionDialog {...dialog} />
        ))}
      {panel === 'disconnect' && <DisconnectDialog {...dialog} />}
      {panel === 'preview' && <PreviewDialog {...dialog} />}
      {panel === 'mappings' && <MappingsDialog {...dialog} />}
      {panel && typeof panel === 'object' && (
        <OrderDialog {...dialog} record={panel} mappings={mappings} />
      )}
      <InvoiceDetailDrawer name={DRAWERS.INVOICE_DETAILS} />
      <PaymentReceiveDetailDrawer name={DRAWERS.PAYMENT_RECEIVED_DETAILS} />
    </section>
  );
}
