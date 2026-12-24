import {
  Button,
  Callout,
  Classes,
  Icon,
  Intent,
  Spinner,
  Tag,
} from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { DisconnectDialog, PreferencesDialog } from './ConnectionDialogs';
import { MappingsDialog } from './MappingsDialog';
import { OrderDialog, OrderRegister } from './OrderRegister';
import styles from './SalesChannels.module.scss';
import { SalesChannelsActionsBar } from './SalesChannelsActionsBar';
import type { OrderFilters } from './OrderRegister';
import type {
  ChannelAction,
  ChannelBulkAction,
  ChannelRecord,
  SalesChannel,
} from '@/hooks/query/sales-channels/queries';
import type { ApiError } from 'openapi-typescript-fetch';
import {
  AppToaster,
  DashboardInsider,
  DashboardPageContent,
} from '@/components';
import { DRAWERS } from '@/constants/drawers';
import {
  DEFAULT_TABLE_SIZE,
  isSmallTableSize,
  TABLES,
} from '@/constants/tables';
import { index as InvoiceDetailDrawer } from '@/containers/Drawers/InvoiceDetailDrawer';
import { index as PaymentReceiveDetailDrawer } from '@/containers/Drawers/PaymentReceiveDetailDrawer';
import { index as RefundCreditNoteDetailDrawer } from '@/containers/Drawers/RefundCreditNoteDetailDrawer';
import { CreditNotesListDrawers } from '@/containers/Sales/CreditNotes/CreditNotesLanding/CreditNotesListDrawers';
import { ConnectorAccess } from '@/ee/sales-channels/ConnectorAccess';
import {
  authorizationErrorMessage,
  useAuthorizationReturn,
} from '@/ee/sales-channels/woocommerce/authorization';
import { WooCommerceConnectionDialog } from '@/ee/sales-channels/woocommerce/WooCommerceConnectionDialog';
import { useSalesChannel } from '@/hooks/query/sales-channels/queries';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useLocalStorage } from '@/hooks/utils/useLocalStorage';

type Panel =
  | 'connect'
  | 'disconnect'
  | 'mappings'
  | 'preferences'
  | ChannelRecord;
export interface ChannelDialogProps {
  channel: SalesChannel;
  busy: boolean;
  close: () => void;
  submit: (action: ChannelAction) => void;
}

/** Displays a safe server explanation or a localized fallback for network failures. */
function errorMessage(error: unknown, action: ChannelAction) {
  const authorizationError = authorizationErrorMessage(error);
  if (authorizationError) return authorizationError;
  const { status, data } = error as ApiError;
  const message = data?.errors?.[0]?.message ?? data?.message;
  if (status && status < 500 && typeof message === 'string') return message;
  if (action.type === 'finish' && action.approved)
    return intl.get('sales_channels.authorization_failed');
  return intl.get('sales_channels.error');
}

/** Isolates open forms and credentials when the user switches workspaces. */
export default function SalesChannelsPage() {
  const organizationId = useAuthOrganizationId();
  return (
    <DashboardInsider name="sales-channels">
      <ConnectorAccess name="WooCommerce">
        <StorePanel key={organizationId} />
      </ConnectorAccess>
    </DashboardInsider>
  );
}

/** Shows the current store, setup controls and previously scanned orders. */
function StorePanel() {
  const [panel, setPanel] = useState<Panel | null>(null);
  const { channel, busy, syncingOrders, finishingAuthorization, update } =
    useSalesChannel({
      dialogOpen: panel !== null,
    });
  const [filters, setFilters] = useState({ search: '', status: 'all' });
  const [selection, setSelection] = useState<{
    source: ChannelRecord[];
    orders: ChannelRecord[];
  }>();
  const [tableSize, setTableSize] = useLocalStorage<string>(
    TABLES.SALES_CHANNELS + '.table_size',
    DEFAULT_TABLE_SIZE,
  );

  /** Refreshes the saved register without reading from WooCommerce. */
  function retry() {
    void channel.refetch();
  }

  /** Deselect orders before a filter change can hide them. */
  function changeFilters(next: OrderFilters) {
    clearSelection();
    setFilters(next);
  }

  /** Remove all checked orders, including selections on other pages. */
  function clearSelection() {
    setSelection(undefined);
  }

  /** Opens the connection form for first-time approval or reconnection. */
  function connect() {
    setPanel('connect');
  }

  /** Confirms removal of the local credentials. */
  function disconnect() {
    setPanel('disconnect');
  }

  /** Syncs orders and refunds immediately using the store's saved start date. */
  function syncOrders() {
    void submit({ type: 'sync' });
  }

  /** Opens the accounting choices for discovered gateways and rates. */
  function mappings() {
    setPanel('mappings');
  }

  /** Opens the current store's sync preferences, including while paused. */
  function preferences() {
    setPanel('preferences');
  }

  /** Keeps the active dialog mounted until the request finishes. */
  function close() {
    if (!busy) setPanel(null);
  }

  /** Applies one change and refreshes the register on a conflict. */
  async function submit(action: ChannelAction) {
    try {
      if (!(await update(action))) return;
      if (action.type !== 'sync') setPanel(null);
      if (action.type === 'authorize') return;
      if (action.type === 'bulk') {
        clearSelection();
        AppToaster.show({
          intent: Intent.SUCCESS,
          message: intl.get('sales_channels.done.bulk_' + action.action, {
            count: action.records.length,
          }),
        });
        return;
      }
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
      const postedRefunds =
        action.type === 'record' &&
        action.action === 'post' &&
        channel.data?.records.some(
          /** A refunded sale issues credit notes alongside the invoice and payment. */
          (order) => order.id === action.id && !!order.refunds?.length,
        );
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: intl.get(
          'sales_channels.done.' + (postedRefunds ? 'post_refunds' : key),
        ),
      });
    } catch (error) {
      AppToaster.show({
        intent: Intent.DANGER,
        message: errorMessage(error, action),
      });
      if (
        (error as ApiError).status === 409 ||
        action.type === 'record' ||
        action.type === 'bulk'
      ) {
        if ((error as ApiError).status === 409) clearSelection();
        setPanel(null);
        retry();
      }
    }
  }

  useAuthorizationReturn(submit);

  if (finishingAuthorization)
    return (
      <div className={styles.loading} role="status">
        <Spinner size={30} />
        <p>{intl.get('sales_channels.authorization_finishing')}</p>
      </div>
    );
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

  const store = channel.data;
  const connected = store.status === 'connected';
  const syncing = connected && store.configured;
  const paused = store.status === 'paused';
  const disabled = busy || !store.configured;
  const dialog = { channel: store, busy, close, submit };
  // A refreshed register must never silently replace the revisions the user selected.
  const selected =
    syncing && selection?.source === store.records ? selection.orders : [];

  /** Bind the selected orders to the register in which they were checked. */
  function selectOrders(orders: ChannelRecord[]) {
    setSelection(orders.length ? { source: store.records, orders } : undefined);
  }

  /** Submit the reviewed revisions for one bulk decision. */
  function bulkAction(command: ChannelBulkAction) {
    void submit({ type: 'bulk', ...command });
  }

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
      <SalesChannelsActionsBar
        channel={store}
        busy={busy}
        syncingOrders={syncingOrders}
        fetching={channel.isFetching}
        selected={selected}
        onBulkAction={bulkAction}
        onClearSelection={clearSelection}
        actions={{
          connect,
          disconnect,
          syncOrders,
          mappings,
          preferences,
          togglePause,
          refresh: retry,
        }}
        filters={filters}
        onFiltersChange={changeFilters}
        tableSize={tableSize}
        onTableSizeChange={setTableSize}
      />
      <DashboardPageContent>
        <div className={styles.store}>
          {channel.isRefetchError && (
            <Callout intent={Intent.DANGER}>
              {intl.get('sales_channels.load_error')}
            </Callout>
          )}
          {(!store.configured ||
            (store.status === 'disconnected' &&
              !store.authorizationAvailable)) && (
            <Callout intent={Intent.WARNING}>
              {intl.get(
                store.configured
                  ? 'sales_channels.authorization_unavailable'
                  : 'sales_channels.disabled',
              )}
            </Callout>
          )}
          <header className={styles.header}>
            <div className={styles.title}>
              <div className={styles.group}>
                <h2>{store.name || 'WooCommerce'}</h2>
                {store.storeUrl && (
                  <Tag
                    minimal
                    intent={connected ? Intent.SUCCESS : Intent.NONE}
                  >
                    {intl.get('sales_channels.' + store.status)}
                  </Tag>
                )}
                {syncing && store.ordersChanged && (
                  <Tag minimal intent={Intent.PRIMARY} role="status">
                    {intl.get('sales_channels.orders_changed')}
                  </Tag>
                )}
              </div>
              {store.storeUrl ? (
                <div className={Classes.TEXT_MUTED}>
                  <bdi>{store.storeUrl}</bdi>
                  {syncing && store.webhooksEnabled && (
                    <> · {intl.get('sales_channels.webhooks_enabled')}</>
                  )}
                  {syncing && store.stockSyncEnabled && (
                    <> · {intl.get('sales_channels.stock_sync_enabled')}</>
                  )}
                  {syncing && (
                    <> · {intl.get('sales_channels.sync_schedule')}</>
                  )}
                  {store.lastSyncAt && (
                    <>
                      {' '}
                      ·{' '}
                      <time dateTime={store.lastSyncAt}>
                        {intl.get('sales_channels.last_sync', {
                          date: new Date(store.lastSyncAt).toLocaleString(
                            intl.getInitOptions().currentLocale,
                            { dateStyle: 'medium', timeStyle: 'short' },
                          ),
                        })}
                      </time>
                    </>
                  )}
                </div>
              ) : (
                <p className={Classes.TEXT_MUTED}>
                  {intl.get('sales_channels.intro')}
                </p>
              )}
            </div>
            {syncing &&
              store.authorizationAvailable &&
              store.webhooksEnabled === false && (
                <Button
                  minimal
                  small
                  intent={Intent.PRIMARY}
                  onClick={connect}
                  disabled={disabled}
                >
                  {intl.get('sales_channels.webhooks_reconnect')}
                </Button>
              )}
          </header>
          {paused && <Callout>{intl.get('sales_channels.pause_hint')}</Callout>}
          {connected && !store.mappings && store.records.length > 0 && (
            <Callout intent={Intent.PRIMARY}>
              {intl.get('sales_channels.mapping_hint')}
            </Callout>
          )}
        </div>
        {store.records.length > 0 ? (
          <OrderRegister
            records={store.records}
            active={syncing}
            busy={busy}
            selected={selected}
            onSelect={selectOrders}
            filters={filters}
            compact={isSmallTableSize(tableSize)}
            open={setPanel}
          />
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
                    : 'sales_channels.first_sync',
                )}
              </h3>
              <p className={Classes.TEXT_MUTED}>
                {intl.get('sales_channels.sync_hint')}
              </p>
              <Button icon="cog" onClick={preferences} disabled={disabled}>
                {intl.get('sales_channels.preferences')}
              </Button>
            </div>
          )
        )}
      </DashboardPageContent>
      {panel === 'connect' && <WooCommerceConnectionDialog {...dialog} />}
      {panel === 'disconnect' && <DisconnectDialog {...dialog} />}
      {panel === 'mappings' && <MappingsDialog {...dialog} />}
      {panel === 'preferences' && <PreferencesDialog {...dialog} />}
      {panel && typeof panel === 'object' && (
        <OrderDialog {...dialog} record={panel} mappings={mappings} />
      )}
      <InvoiceDetailDrawer name={DRAWERS.INVOICE_DETAILS} />
      <PaymentReceiveDetailDrawer name={DRAWERS.PAYMENT_RECEIVED_DETAILS} />
      <CreditNotesListDrawers />
      <RefundCreditNoteDetailDrawer name={DRAWERS.REFUND_CREDIT_NOTE_DETAILS} />
    </section>
  );
}
