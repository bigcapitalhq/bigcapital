import {
  BP_Table as ConnectionsTable,
  type BP_TableFeatures,
} from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import {
  Alignment,
  Button,
  Callout,
  Classes,
  Dialog,
  DialogBody,
  Intent,
  NavbarGroup,
  Popover,
} from '@blueprintjs/core';
import { ArrowsCwIcon, DotsThreeIcon, PlusIcon } from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { Link, useHistory } from 'react-router-dom';
import { ChannelLoading, errorMessage } from './ChannelFeedback';
import { DisconnectDialog, PreferencesDialog } from './ConnectionDialogs';
import {
  ConnectionStatusDialog,
  ConnectionStatusTag,
  LastSyncTime,
} from './ConnectionStatus';
import { MappingsDialog } from './MappingsDialog';
import styles from './SalesChannels.module.scss';
import { StoreMenu, type StoreCommand } from './StoreMenu';
import type {
  ChannelAction,
  Connection,
} from '@/hooks/query/sales-channels/queries';
import type { ApiError } from 'openapi-typescript-fetch';
import {
  AppToaster,
  DashboardActionsBar,
  DashboardContentTable,
  DashboardInsider,
  DashboardPageContent,
} from '@/components';
import {
  getDashboardTableProps,
  getRowId,
} from '@/components/Datatable/blueprintTable';
import { ConnectorAccess } from '@/ee/sales-channels/ConnectorAccess';
import { WooCommerceConnectionDialog } from '@/ee/sales-channels/woocommerce/WooCommerceConnectionDialog';
import {
  useChannelCommands,
  useConnections,
  useSalesChannel,
} from '@/hooks/query/sales-channels/queries';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { WooCommerceLogo } from '@/icons/WooCommerceLogo';

const column = createColumnHelper<BP_TableFeatures, Connection>();
type Panel =
  | { kind: 'connect'; store?: Connection }
  | {
      kind: Exclude<StoreCommand, 'connect' | 'togglePause'> | 'status';
      store: Connection;
    };

/**
 * Keeps connector management behind the same license and workspace feature as transactions.
 */
export default function ConnectorsPage() {
  const organizationId = useAuthOrganizationId();
  return (
    <DashboardInsider name="sales-channel-connectors">
      <ConnectorAccess name="WooCommerce">
        <Directory key={organizationId} />
      </ConnectorAccess>
    </DashboardInsider>
  );
}

/**
 * Links directly to the selected connection, including historical registers.
 */
function transactionsPath(store: Connection) {
  return '/sales-channels?channelId=' + store.id;
}

interface RowActions {
  busy: boolean;
  disabled: boolean;
  cannotAuthorize: boolean;
  open: (panel: Panel) => void;
  toggle: (store: Connection) => void;
}

/**
 * Keeps each menu bound to the ID and version displayed in its row.
 */
function ConnectionMenu({
  store,
  actions,
}: {
  store: Connection;
  actions: RowActions;
}) {
  const history = useHistory();

  /**
   * Opens the selected store's transaction register.
   */
  function view() {
    history.push(transactionsPath(store));
  }

  return (
    <Popover
      minimal
      placement="bottom-end"
      content={
        <StoreMenu
          status={store.status}
          view={view}
          disabled={actions.disabled}
          cannotAuthorize={actions.cannotAuthorize}
          actions={{
            /**
             * Rotate credentials for this URL.
             */
            connect: () => actions.open({ kind: 'connect', store }),
            /**
             * Confirm revocation of this store's credentials.
             */
            disconnect: () => actions.open({ kind: 'disconnect', store }),
            /**
             * Load the selected connection's mappings.
             */
            mappings: () => actions.open({ kind: 'mappings', store }),
            /**
             * Load this store's independent sync preferences.
             */
            preferences: () => actions.open({ kind: 'preferences', store }),
            /**
             * Submit the status change with the displayed version.
             */
            togglePause: () => actions.toggle(store),
          }}
        />
      }
    >
      <Button
        small
        minimal
        disabled={actions.busy}
        icon={<DotsThreeIcon />}
        aria-haspopup="menu"
        aria-label={intl.get('sales_channels.store_actions', {
          store: store.name,
        })}
        data-testId={'connector-actions-' + store.id}
      />
    </Popover>
  );
}

/**
 * Shows identity and recent sync information without querying order or credential data.
 */
function connectionColumns(actions: RowActions) {
  return column.columns([
    column.accessor('name', {
      header: intl.get('sales_channels.name'),
      size: 240,
      /**
       * Keep the provider logo beside the store name.
       */
      cell: ({ row, getValue }) => (
        <div className={styles.connectorName}>
          <WooCommerceLogo width={44} height={16} />
          <Link
            to={transactionsPath(row.original)}
            className={Classes.TEXT_OVERFLOW_ELLIPSIS}
          >
            <bdi>{getValue()}</bdi>
          </Link>
        </div>
      ),
    }),
    column.accessor('storeUrl', {
      header: intl.get('sales_channels.url'),
      size: 290,
      /**
       * Preserve URL direction in Arabic.
       */
      cell: ({ getValue }) => (
        <bdi dir="ltr" title={getValue()}>
          {getValue()}
        </bdi>
      ),
    }),
    column.accessor('status', {
      header: intl.get('sales_channels.status'),
      size: 150,
      /**
       * Localize each connection state without relying on color alone.
       */
      cell: ({ row, getValue }) => {
        /**
         * Load details for this row only when its status is opened.
         */
        function showStatus() {
          actions.open({ kind: 'status', store: row.original });
        }
        return (
          <ConnectionStatusTag
            status={getValue()}
            onClick={actions.busy ? undefined : showStatus}
          />
        );
      },
    }),
    column.accessor('lastSyncAt', {
      header: intl.get('sales_channels.last_sync_column'),
      size: 210,
      /**
       * Sort using the original timestamp and display the localized date and time.
       */
      cell: ({ getValue }) => {
        const date = getValue();
        return date ? <LastSyncTime date={date} /> : '—';
      },
    }),
    column.display({
      id: 'actions',
      size: 52,
      enableResizing: false,
      meta: { textAlign: 'center' },
      /**
       * Offer only the operations available to this store.
       */
      cell: ({ row }) => (
        <ConnectionMenu store={row.original} actions={actions} />
      ),
    }),
  ]);
}

/**
 * Loads connection settings for status, accounting and preference dialogs without opening the register.
 */
function Directory() {
  const directory = useConnections();
  const data = directory.data;
  const [panel, setPanel] = useState<Panel>();
  const { busy, update } = useChannelCommands();
  const detailsPanel =
    panel?.kind === 'mappings' ||
    panel?.kind === 'preferences' ||
    panel?.kind === 'status'
      ? panel
      : undefined;
  const details = useSalesChannel(detailsPanel?.store.id, false);
  const disabled = busy || !data?.configured;
  const cannotAuthorize = disabled || !data?.authorizationAvailable;

  /**
   * Refresh the list and its connection versions.
   */
  function refresh() {
    void directory.refetch();
  }

  /**
   * Add a new store without reusing another row's URL, name or version.
   */
  function add() {
    setPanel({ kind: 'connect' });
  }

  /**
   * Keep pending changes bound to their dialog until the server replies.
   */
  function close() {
    if (!busy) setPanel(undefined);
  }

  /**
   * Apply one versioned change and discard stale forms on conflict.
   */
  async function submit(action: ChannelAction, store = panel?.store) {
    try {
      if (!(await update(action, store?.id))) return;
      setPanel(undefined);
      if (action.type === 'authorize') return;
      const key = action.type === 'status' ? action.status : action.type;
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: intl.get('sales_channels.done.' + key),
      });
    } catch (error) {
      AppToaster.show({
        intent: Intent.DANGER,
        message: errorMessage(error, action),
      });
      if ((error as ApiError).status === 409) {
        setPanel(undefined);
        refresh();
      }
    }
  }

  /**
   * Change the status of the row whose menu was opened.
   */
  function toggle(store: Connection) {
    void submit(
      {
        type: 'status',
        version: store.version,
        status: store.status === 'paused' ? 'connected' : 'paused',
      },
      store,
    );
  }

  const columns = connectionColumns({
    busy,
    disabled,
    cannotAuthorize,
    open: setPanel,
    toggle,
  });
  if (!data) return <ChannelLoading query={directory} />;
  const dialog = { busy, close, submit };
  const { connections } = data;
  return (
    <section className={styles.page} data-testId="sales-channel-connectors">
      <DashboardActionsBar name="sales-channel-connectors">
        <NavbarGroup>
          <Button
            minimal
            icon={<PlusIcon />}
            onClick={add}
            disabled={cannotAuthorize}
            data-testId="channel-add"
          >
            {intl.get('sales_channels.add_connection')}
          </Button>
        </NavbarGroup>
        <NavbarGroup align={Alignment.RIGHT}>
          <Button
            minimal
            icon={<ArrowsCwIcon />}
            aria-label={intl.get('refresh')}
            disabled={busy}
            loading={directory.isFetching}
            onClick={refresh}
          />
        </NavbarGroup>
      </DashboardActionsBar>
      <DashboardPageContent>
        {directory.isRefetchError && (
          <Callout intent={Intent.DANGER}>
            {intl.get('sales_channels.load_error')}
          </Callout>
        )}
        {(!data.configured || !data.authorizationAvailable) && (
          <Callout intent={Intent.WARNING}>
            {intl.get(
              data.configured
                ? 'sales_channels.authorization_unavailable'
                : 'sales_channels.disabled',
            )}
          </Callout>
        )}
        {connections.length ? (
          <DashboardContentTable>
            <ConnectionsTable
              {...getDashboardTableProps(false)}
              data={connections}
              columns={columns}
              getRowId={getRowId}
              enableRowHeader={false}
              enableSorting
              enableGhostCells
            />
          </DashboardContentTable>
        ) : (
          <div className={styles.empty}>
            <WooCommerceLogo
              className={styles.emptyConnectorLogo}
              width={64}
              height={20}
            />
            <h3>{intl.get('sales_channels.no_stores')}</h3>
            <p>{intl.get('sales_channels.no_stores_hint')}</p>
          </div>
        )}
      </DashboardPageContent>
      {detailsPanel && !details.data && (
        <Dialog
          isOpen
          onClose={close}
          title={intl.get(
            detailsPanel.kind === 'status'
              ? 'sales_channels.connection_status'
              : 'sales_channels.' + detailsPanel.kind,
          )}
        >
          <DialogBody>
            <ChannelLoading query={details} />
          </DialogBody>
        </Dialog>
      )}
      {panel?.kind === 'connect' && (
        <WooCommerceConnectionDialog
          {...dialog}
          channel={{
            authorizationAvailable: data.authorizationAvailable,
            suggestedStoreUrl: data.suggestedStoreUrl,
            ...(panel.store ?? { name: '', storeUrl: '', version: 0 }),
          }}
        />
      )}
      {panel?.kind === 'disconnect' && (
        <DisconnectDialog {...dialog} channel={panel.store} />
      )}
      {panel?.kind === 'status' && details.data && (
        <ConnectionStatusDialog channel={details.data} close={close} />
      )}
      {panel?.kind === 'preferences' && details.data && (
        <PreferencesDialog {...dialog} channel={details.data} />
      )}
      {panel?.kind === 'mappings' && details.data && (
        <MappingsDialog {...dialog} channel={details.data} />
      )}
    </section>
  );
}
