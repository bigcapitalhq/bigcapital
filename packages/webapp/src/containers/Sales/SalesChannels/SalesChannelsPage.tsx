import {
  Button,
  Callout,
  Classes,
  Intent,
  NavbarGroup,
  Spinner,
  Tag,
} from '@blueprintjs/core';
import { FolderOpenIcon, GearIcon, StoreIcon } from '@blueprintjs/icons/next';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { Link, useHistory, useLocation } from 'react-router-dom';
import { ChannelLoading, errorMessage } from './ChannelFeedback';
import { DisconnectDialog, PreferencesDialog } from './ConnectionDialogs';
import {
  ConnectionStatusDialog,
  ConnectionStatusTag,
  LastSyncTime,
} from './ConnectionStatus';
import { MappingsDialog } from './MappingsDialog';
import { OrderDialog, OrderRegister, UndoPostingAlert } from './OrderRegister';
import styles from './SalesChannels.module.scss';
import {
  SalesChannelsActionsBar,
  StoreSelector,
} from './SalesChannelsActionsBar';
import type { OrderFilters } from './OrderRegister';
import type {
  ChannelAction,
  ChannelBulkAction,
  ChannelRecord,
  Connection,
  SalesChannel,
} from '@/hooks/query/sales-channels/queries';
import type { ApiError } from 'openapi-typescript-fetch';
import {
  AppToaster,
  DashboardActionsBar,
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
import { useAuthorizationReturn } from '@/ee/sales-channels/woocommerce/authorization';
import { WooCommerceConnectionDialog } from '@/ee/sales-channels/woocommerce/WooCommerceConnectionDialog';
import {
  useChannelCommands,
  useConnections,
  useSalesChannel,
} from '@/hooks/query/sales-channels/queries';
import {
  useAuthOrganizationId,
  useAuthUserId,
} from '@/hooks/state/authentication';
import { useDispatchAction } from '@/hooks/state/dashboard';
import { useLocalStorage } from '@/hooks/utils/useLocalStorage';
import { closeDrawer } from '@/store/dashboard/dashboard.actions';

type Panel =
  | 'connect'
  | 'disconnect'
  | 'mappings'
  | 'preferences'
  | 'status'
  | ChannelRecord;
export interface ChannelDialogProps<
  K extends keyof SalesChannel = keyof SalesChannel,
> {
  channel: Pick<SalesChannel, K>;
  busy: boolean;
  close: () => void;
  submit: (action: ChannelAction) => void;
}

/**
 * Isolates open forms and credentials when the user switches workspaces.
 */
export default function SalesChannelsPage() {
  const organizationId = useAuthOrganizationId();
  const userId = useAuthUserId();
  const storageKey = `sales-channels.woocommerce.${organizationId}.${userId}`;
  return (
    <DashboardInsider name="sales-channels">
      <ConnectorAccess name="WooCommerce">
        <Transactions key={storageKey} storageKey={storageKey} />
      </ConnectorAccess>
    </DashboardInsider>
  );
}

/**
 * Handles the browser return before choosing a register, including the first store in an organization.
 */
function Transactions({ storageKey }: { storageKey: string }) {
  const directory = useConnections();
  const { update, finishingAuthorization } = useChannelCommands();
  const history = useHistory();
  const location = useLocation();
  const [remembered, remember] = useLocalStorage<number | null>(
    storageKey,
    null,
  );
  const stores = directory.data?.connections ?? [];
  const requested = Number(
    new URLSearchParams(location.search).get('channelId'),
  );
  const selected =
    stores.find(
      /**
       * A direct link can select even a disconnected store.
       */
      (store) => store.id === requested,
    ) ??
    stores.find(
      /**
       * Restore the last store only if it still belongs to this organization.
       */
      (store) => store.id === remembered,
    ) ??
    stores.find(
      /**
       * Prefer an active register for the first visit.
       */
      (store) => store.status === 'connected',
    ) ??
    stores[0];

  useEffect(
    /**
     * Remember direct links as well as manual choices.
     */
    () => {
      if (selected && remembered !== selected.id && !finishingAuthorization)
        remember(selected.id);
    },
    [selected, remembered, remember, finishingAuthorization],
  );

  /**
   * Preserve unrelated query parameters and the fragment when switching stores.
   */
  function selectStore(id: number, replace = false) {
    const current = history.location;
    const params = new URLSearchParams(current.search);
    params.set('channelId', String(id));
    const next = { ...current, search: params.toString() };
    if (replace) history.replace(next);
    else history.push(next);
  }

  /**
   * Select only the ID confirmed by the authenticated approval response.
   */
  async function finish(action: ChannelAction) {
    if (action.type !== 'finish') return;
    try {
      const result = await update(action);
      if (!result) return;
      if (result.channelId) selectStore(result.channelId, true);
      AppToaster.show({
        intent: action.approved ? Intent.SUCCESS : Intent.NONE,
        message: intl.get(
          action.approved
            ? 'sales_channels.done.connect'
            : 'sales_channels.authorization_cancelled',
        ),
      });
    } catch (error) {
      AppToaster.show({
        intent: Intent.DANGER,
        message: errorMessage(error, action),
      });
    }
  }

  useAuthorizationReturn(finish);
  if (finishingAuthorization)
    return (
      <div className={styles.loading} role="status">
        <Spinner size={30} />
        <p>{intl.get('sales_channels.authorization_finishing')}</p>
      </div>
    );
  if (!directory.data) return <ChannelLoading query={directory} />;
  if (!selected)
    return (
      <div className={styles.empty} data-testId="channels-empty">
        <StoreIcon size={28} className={Classes.TEXT_MUTED} />
        <h3>{intl.get('sales_channels.no_stores')}</h3>
        <p>{intl.get('sales_channels.no_stores_hint')}</p>
        <Link to="/sales-channels/connectors">
          {intl.get('sales_channels.manage_connectors')}
        </Link>
      </div>
    );
  return (
    <StorePanel
      key={selected.id}
      connection={selected}
      stores={stores}
      selectStore={selectStore}
    />
  );
}

/**
 * Shows the current store, setup controls and previously scanned orders.
 */
function StorePanel({
  connection,
  stores,
  selectStore,
}: {
  connection: Connection;
  stores: Connection[];
  selectStore: (id: number) => void;
}) {
  const channelId = connection.id;
  const dismissDrawer = useDispatchAction(closeDrawer);
  useEffect(
    /**
     * Native document drawers live in Redux and otherwise survive a register change.
     */
    () => {
      /**
       * Close documents from the previous store when leaving this register.
       */
      return () => {
        for (const drawer of [
          DRAWERS.INVOICE_DETAILS,
          DRAWERS.PAYMENT_RECEIVED_DETAILS,
          DRAWERS.CREDIT_NOTE_DETAILS,
          DRAWERS.CREDIT_NOTE_SEND_MAIL,
          DRAWERS.REFUND_CREDIT_NOTE_DETAILS,
        ])
          dismissDrawer(drawer);
      };
    },
    [dismissDrawer],
  );
  const [panel, setPanel] = useState<Panel | null>(null);
  const [undoOrder, setUndoOrder] = useState<ChannelRecord | null>(null);
  const { busy, syncingOrders, update } = useChannelCommands();
  const channel = useSalesChannel(channelId, !panel && !undoOrder && !busy);
  const [filters, setFilters] = useState({ search: '', status: 'all' });
  const [selection, setSelection] = useState<{
    source: ChannelRecord[];
    orders: ChannelRecord[];
  }>();
  const [tableSize, setTableSize] = useLocalStorage<string>(
    TABLES.SALES_CHANNELS + '.table_size',
    DEFAULT_TABLE_SIZE,
  );

  /**
   * Refreshes the saved register without reading from WooCommerce.
   */
  function retry() {
    void channel.refetch();
  }

  /**
   * Deselect orders before a filter change can hide them.
   */
  function changeFilters(next: OrderFilters) {
    clearSelection();
    setFilters(next);
  }

  /**
   * Remove all checked orders, including selections on other pages.
   */
  function clearSelection() {
    setSelection(undefined);
  }

  /**
   * Opens the connection form for first-time approval or reconnection.
   */
  function connect() {
    setPanel('connect');
  }

  /**
   * Confirms removal of the local credentials.
   */
  function disconnect() {
    setPanel('disconnect');
  }

  /**
   * Syncs orders and refunds immediately using the store's saved start date.
   */
  function syncOrders() {
    void submit({ type: 'sync' });
  }

  /**
   * Opens the accounting choices for discovered gateways and rates.
   */
  function mappings() {
    setPanel('mappings');
  }

  /**
   * Opens the current store's sync preferences, including while paused.
   */
  function preferences() {
    setPanel('preferences');
  }

  /**
   * Shows the selected store's connection and sync details.
   */
  function showStatus() {
    setPanel('status');
  }

  /**
   * Keeps the active dialog mounted until the request finishes.
   */
  function close() {
    if (!busy) setPanel(null);
  }

  /**
   * Cancel just the warning when it was opened from order details.
   */
  function cancelUndo() {
    if (!busy) setUndoOrder(null);
  }

  /**
   * Reveal excluded orders only when the operator follows the success message.
   */
  function showExcluded() {
    changeFilters({ status: 'excluded', search: '' });
  }

  /**
   * Applies one change and refreshes the register on a conflict.
   */
  async function submit(action: ChannelAction) {
    try {
      if (!(await update(action, channelId))) return;
      if (action.type !== 'sync') setPanel(null);
      if (action.type === 'authorize') return;
      if (action.type === 'record' && action.action === 'undo' && undoOrder) {
        setUndoOrder(null);
        AppToaster.show({
          intent: Intent.SUCCESS,
          message: intl.get('sales_channels.done.undo', {
            number: undoOrder.number,
          }),
          action:
            filters.status !== 'all'
              ? {
                  text: intl.get('sales_channels.view_excluded'),
                  onClick: showExcluded,
                }
              : undefined,
        });
        return;
      }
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
          /**
           * A refunded sale issues credit notes alongside the invoice and payment.
           */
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
        setUndoOrder(null);
        setPanel(null);
        retry();
      }
    }
  }

  if (!channel.data)
    return (
      <section className={styles.page}>
        <DashboardActionsBar name="sales-channels">
          <NavbarGroup>
            <StoreSelector
              channel={connection}
              stores={stores}
              selectStore={selectStore}
              busy={busy}
            />
          </NavbarGroup>
        </DashboardActionsBar>
        <ChannelLoading query={channel} />
      </section>
    );

  const store = channel.data;
  const connected = store.status === 'connected';
  const syncing = connected && store.configured;
  const paused = store.status === 'paused';
  const needsMappings =
    !store.mappings?.gateways?.length ||
    (!store.productTrackingEnabled && !store.mappings.confirmNonInventory);
  const disabled = busy || !store.configured;
  const dialog = { channel: store, busy, close, submit };
  // A refreshed register must never silently replace the revisions the user selected.
  const selected =
    syncing && selection?.source === store.records ? selection.orders : [];

  /**
   * Bind the selected orders to the register in which they were checked.
   */
  function selectOrders(orders: ChannelRecord[]) {
    setSelection(orders.length ? { source: store.records, orders } : undefined);
  }

  /**
   * Submit the reviewed revisions for one bulk decision.
   */
  function bulkAction(command: ChannelBulkAction) {
    void submit({ type: 'bulk', ...command });
  }

  /**
   * Changes the connection state without removing the stored credentials.
   */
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
        stores={stores}
        selectStore={selectStore}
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
          showStatus,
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
                  <ConnectionStatusTag
                    status={store.status}
                    onClick={busy ? undefined : showStatus}
                  />
                )}
                {syncing && store.ordersChanged && (
                  <Tag minimal intent={Intent.PRIMARY} role="status">
                    {intl.get('sales_channels.orders_changed')}
                  </Tag>
                )}
              </div>
              {store.storeUrl ? (
                <div className={Classes.TEXT_MUTED}>
                  <bdi dir="ltr">{store.storeUrl}</bdi>
                  {store.lastSyncAt && (
                    <>
                      {' · '}
                      <LastSyncTime date={store.lastSyncAt} withLabel />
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
          {connected && needsMappings && store.records.length > 0 && (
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
            undo={setUndoOrder}
          />
        ) : (
          connected && (
            <div className={styles.empty}>
              <FolderOpenIcon size={28} className={Classes.TEXT_MUTED} />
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
              <Button
                icon={<GearIcon />}
                onClick={preferences}
                disabled={disabled}
              >
                {intl.get('sales_channels.preferences')}
              </Button>
            </div>
          )
        )}
      </DashboardPageContent>
      {panel === 'status' && (
        <ConnectionStatusDialog channel={store} close={close} />
      )}
      {panel === 'connect' && <WooCommerceConnectionDialog {...dialog} />}
      {panel === 'disconnect' && <DisconnectDialog {...dialog} />}
      {panel === 'mappings' && <MappingsDialog {...dialog} />}
      {panel === 'preferences' && <PreferencesDialog {...dialog} />}
      {panel && typeof panel === 'object' && (
        <OrderDialog
          {...dialog}
          record={panel}
          mappings={mappings}
          undo={setUndoOrder}
        />
      )}
      {undoOrder && (
        <UndoPostingAlert {...dialog} record={undoOrder} close={cancelUndo} />
      )}
      <InvoiceDetailDrawer name={DRAWERS.INVOICE_DETAILS} />
      <PaymentReceiveDetailDrawer name={DRAWERS.PAYMENT_RECEIVED_DETAILS} />
      <CreditNotesListDrawers />
      <RefundCreditNoteDetailDrawer name={DRAWERS.REFUND_CREDIT_NOTE_DETAILS} />
    </section>
  );
}
