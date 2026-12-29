import {
  Alignment,
  Button,
  Intent,
  MenuItem,
  NavbarDivider,
  NavbarGroup,
  Popover,
} from '@blueprintjs/core';
import {
  ArrowArcLeftIcon,
  ArrowsCwIcon,
  CaretDownIcon,
  CircleSlashIcon,
  DotsThreeIcon,
  LinkIcon,
  PlayIcon,
  TableArrowsCwIcon,
  XIcon,
} from '@blueprintjs/icons/next';
import { Select } from '@blueprintjs/select';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import { StoreMenu } from './StoreMenu';
import type { OrderFilters } from './useOrderRegister';
import type {
  ChannelBulkAction,
  ChannelRecord,
  Connection,
  SalesChannel,
} from '@/hooks/query/sales-channels/queries';
import type { ItemRenderer } from '@blueprintjs/select';
import type { KeyboardEvent } from 'react';
import {
  DashboardActionsBar,
  DashboardRowsHeightButton,
  DashboardSearchButton,
} from '@/components';
import { WooCommerceLogo } from '@/icons/WooCommerceLogo';

const statuses: OrderFilters['status'][] = [
  'all',
  'ready',
  'review',
  'waiting',
  'posted',
  'excluded',
];

interface SalesChannelsActionsBarProps {
  stores: Connection[];
  selectStore: (id: number) => void;
  channel: SalesChannel;
  hasOrders: boolean;
  busy: boolean;
  syncingOrders: boolean;
  fetching: boolean;
  selected: ChannelRecord[];
  onBulkAction: (command: ChannelBulkAction) => void;
  onClearSelection: () => void;
  actions: {
    connect: () => void;
    disconnect: () => void;
    syncOrders: () => void;
    mappings: () => void;
    preferences: () => void;
    showStatus: () => void;
    togglePause: () => void;
    refresh: () => void;
  };
  filters: OrderFilters;
  onFiltersChange: (filters: OrderFilters) => void;
  tableSize: string;
  onTableSizeChange: (size: string) => void;
}

/**
 * Show each action with the number of checked orders it will change.
 */
function OrderBulkActions({
  selected,
  busy,
  onBulkAction,
  onClearSelection,
}: Pick<
  SalesChannelsActionsBarProps,
  'selected' | 'busy' | 'onBulkAction' | 'onClearSelection'
>) {
  const exclude: ChannelBulkAction['records'] = [];
  const restore: ChannelBulkAction['records'] = [];
  for (const { id, revision, status } of selected) {
    const group = status === 'excluded' ? restore : exclude;
    group.push({ id, revision });
  }

  /**
   * Exclude only selected orders that are still in the active register.
   */
  function excludeOrders() {
    onBulkAction({ action: 'exclude', records: exclude });
  }

  /**
   * Restore only selected orders that were previously excluded.
   */
  function unexcludeOrders() {
    onBulkAction({ action: 'restore', records: restore });
  }

  return (
    <>
      <NavbarDivider />
      {exclude.length > 0 && (
        <Button
          minimal
          icon={<CircleSlashIcon />}
          intent={Intent.DANGER}
          disabled={busy}
          onClick={excludeOrders}
          text={intl.get('sales_channels.bulk_exclude', {
            count: exclude.length,
          })}
        />
      )}
      {restore.length > 0 && (
        <Button
          minimal
          icon={<ArrowArcLeftIcon />}
          intent={Intent.PRIMARY}
          disabled={busy}
          onClick={unexcludeOrders}
          text={intl.get('sales_channels.bulk_restore', {
            count: restore.length,
          })}
        />
      )}
      <Button
        minimal
        icon={<XIcon />}
        aria-label={intl.get('sales_channels.clear_selection')}
        disabled={busy}
        onClick={onClearSelection}
      />
    </>
  );
}

/**
 * Uses the same localized status label in the trigger and its list of options.
 */
function statusLabel(status: string) {
  return intl.get('sales_channels.' + status);
}

/**
 * Dismisses the unfiltered Select on Escape while keyboard focus remains on its trigger.
 */
function handleStatusKeyDown(event: KeyboardEvent<HTMLElement>) {
  const { currentTarget, key } = event;
  if (
    key === 'Escape' &&
    currentTarget.getAttribute('aria-expanded') === 'true'
  ) {
    event.preventDefault();
    event.stopPropagation();
    currentTarget.click();
  }
}

/**
 * Matches the display name or any part of the canonical address.
 */
function matchesStore(query: string, store: Connection) {
  return (store.name + ' ' + store.storeUrl)
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}

/**
 * Shows the connector and URL so stores with identical names can be distinguished in the dropdown.
 */
function storeOptionLabel(store: Connection) {
  return (
    <span className={styles.connectorName}>
      <WooCommerceLogo width={44} height={16} />
      <span className={styles.storeLabel}>
        <bdi>{store.name}</bdi>
        <bdi dir="ltr">{store.storeUrl}</bdi>
      </span>
    </span>
  );
}

/**
 * Keeps the store switcher usable even if a register cannot load.
 */
export function StoreSelector({
  stores,
  selectStore,
  channel,
  busy,
}: Pick<SalesChannelsActionsBarProps, 'stores' | 'selectStore' | 'busy'> & {
  channel: Pick<SalesChannel, 'name' | 'id'>;
}) {
  /**
   * Highlights the active connection separately from the current keyboard choice.
   */
  const renderStore: ItemRenderer<Connection> = (
    store,
    { handleClick, handleFocus, id, modifiers, ref },
  ) => (
    <MenuItem
      key={store.id}
      id={id}
      ref={ref}
      roleStructure="listoption"
      active={modifiers.active}
      selected={store.id === channel.id}
      text={storeOptionLabel(store)}
      onClick={handleClick}
      onFocus={handleFocus}
    />
  );

  /**
   * Switches the register without remounting the current store unnecessarily.
   */
  function chooseStore(store: Connection) {
    if (store.id !== channel.id) selectStore(store.id);
  }

  return (
    <Select
      items={stores}
      itemRenderer={renderStore}
      itemPredicate={matchesStore}
      onItemSelect={chooseStore}
      disabled={busy}
      resetOnClose
      inputProps={{ placeholder: intl.get('sales_channels.search_stores') }}
      noResults={
        <MenuItem disabled text={intl.get('sales_channels.no_stores_found')} />
      }
      popoverProps={{
        minimal: true,
        placement: 'bottom-start',
        popoverClassName: styles.storePicker,
      }}
      popoverTargetProps={{
        'aria-label': intl.get('sales_channels.select_store'),
      }}
    >
      <Button
        minimal
        disabled={busy}
        endIcon={<CaretDownIcon />}
        text={
          <span className={styles.storeLabel}>
            <bdi>{channel.name}</bdi>
          </span>
        }
        data-testId="channel-selector"
      />
    </Select>
  );
}

/**
 * Keeps store actions and filters available above the order register.
 */
export function SalesChannelsActionsBar({
  stores,
  selectStore,
  channel,
  hasOrders,
  busy,
  syncingOrders,
  fetching,
  selected,
  onBulkAction,
  onClearSelection,
  actions,
  filters,
  onFiltersChange,
  tableSize,
  onTableSizeChange,
}: SalesChannelsActionsBarProps) {
  const connected = channel.status === 'connected';
  const disabled = busy || !channel.configured;
  const cannotAuthorize = disabled || !channel.authorizationAvailable;

  /**
   * Searches all synced orders and resets pagination.
   */
  function searchOrders(search: string) {
    onFiltersChange({ ...filters, search });
  }

  /**
   * Applies a status filter to all synced orders.
   */
  function filterOrders(status: OrderFilters['status']) {
    onFiltersChange({ ...filters, status });
  }

  /**
   * Marks the selected status separately from the option highlighted by keyboard navigation.
   */
  const renderStatus: ItemRenderer<OrderFilters['status']> = (
    status,
    { handleClick, handleFocus, id, modifiers, ref },
  ) => (
    <MenuItem
      key={status}
      id={id}
      ref={ref}
      roleStructure="listoption"
      active={modifiers.active}
      selected={filters.status === status}
      text={statusLabel(status)}
      onClick={handleClick}
      onFocus={handleFocus}
    />
  );

  return (
    <DashboardActionsBar name="sales-channels" className={styles.actions}>
      <NavbarGroup>
        <StoreSelector
          stores={stores}
          selectStore={selectStore}
          channel={channel}
          busy={busy}
        />
        <NavbarDivider />
        {connected && (
          <Button
            minimal
            icon={<TableArrowsCwIcon />}
            onClick={actions.syncOrders}
            loading={syncingOrders}
            disabled={disabled}
            data-testId="channel-sync"
          >
            {intl.get('sales_channels.sync')}
          </Button>
        )}
        {channel.status === 'paused' && (
          <Button
            minimal
            icon={<PlayIcon />}
            disabled={disabled}
            onClick={actions.togglePause}
          >
            {intl.get('sales_channels.resume')}
          </Button>
        )}
        {channel.status === 'disconnected' && (
          <Button
            minimal
            icon={<LinkIcon />}
            onClick={actions.connect}
            disabled={cannotAuthorize}
            data-testId="channel-connect"
          >
            {intl.get(
              channel.storeUrl
                ? 'sales_channels.reconnect'
                : 'sales_channels.connect',
            )}
          </Button>
        )}
        {hasOrders && (
          <>
            <Select
              items={statuses}
              filterable={false}
              itemRenderer={renderStatus}
              onItemSelect={filterOrders}
              menuProps={{ 'aria-label': intl.get('sales_channels.status') }}
              popoverProps={{ minimal: true, placement: 'bottom-start' }}
              popoverTargetProps={{
                'aria-label': intl.get('sales_channels.status'),
                onKeyDown: handleStatusKeyDown,
              }}
            >
              <Button
                minimal
                endIcon={<CaretDownIcon />}
                text={statusLabel(filters.status)}
              />
            </Select>
            <NavbarDivider />
            <DashboardRowsHeightButton
              value={tableSize}
              onChange={onTableSizeChange}
            />
          </>
        )}
        {selected.length > 0 && (
          <OrderBulkActions
            selected={selected}
            busy={busy}
            onBulkAction={onBulkAction}
            onClearSelection={onClearSelection}
          />
        )}
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        {hasOrders && (
          <DashboardSearchButton
            value={filters.search}
            onChange={searchOrders}
            isLoading={fetching}
          />
        )}
        <Popover
          minimal
          placement="bottom-end"
          content={
            <StoreMenu
              status={channel.status}
              showStatus={actions.showStatus}
              disabled={disabled}
              cannotAuthorize={cannotAuthorize}
              actions={actions}
            />
          }
        >
          <Button
            minimal
            icon={<DotsThreeIcon />}
            aria-label={intl.get('sales_channels.settings')}
            aria-haspopup="menu"
            disabled={busy}
            data-testId="channel-settings"
          />
        </Popover>
        <NavbarDivider />
        <Button
          minimal
          icon={<ArrowsCwIcon />}
          aria-label={intl.get('refresh')}
          disabled={busy}
          loading={fetching}
          onClick={actions.refresh}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}
