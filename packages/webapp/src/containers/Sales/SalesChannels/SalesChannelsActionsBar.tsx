import {
  Alignment,
  Button,
  HTMLSelect,
  InputGroup,
  Intent,
  Menu,
  MenuItem,
  NavbarDivider,
  NavbarGroup,
  Popover,
} from '@blueprintjs/core';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import type { OrderFilters } from './OrderRegister';
import type { SalesChannel } from '@/hooks/query/sales-channels/queries';
import type { ChangeEvent } from 'react';
import { DashboardActionsBar, DashboardRowsHeightButton } from '@/components';

const statuses = ['all', 'ready', 'review', 'waiting', 'posted', 'excluded'];

interface SalesChannelsActionsBarProps {
  channel: SalesChannel;
  busy: boolean;
  fetching: boolean;
  actions: {
    connect: () => void;
    disconnect: () => void;
    preview: () => void;
    mappings: () => void;
    togglePause: () => void;
    refresh: () => void;
  };
  filters: OrderFilters;
  onFiltersChange: (filters: OrderFilters) => void;
  tableSize: string;
  onTableSizeChange: (size: string) => void;
}

/** Builds a localized filter option. */
function statusOption(value: string) {
  return { value, label: intl.get('sales_channels.' + value) };
}

/** Keeps store actions and order filters available above the saved preview. */
export function SalesChannelsActionsBar({
  channel,
  busy,
  fetching,
  actions,
  filters,
  onFiltersChange,
  tableSize,
  onTableSizeChange,
}: SalesChannelsActionsBarProps) {
  const connected = channel.status === 'connected';
  const disabled = busy || !channel.configured;
  const cannotAuthorize = disabled || !channel.authorizationAvailable;
  const hasOrders = channel.records.length > 0;

  /** Resets pagination when the search changes by filtering the full preview. */
  function searchOrders(event: ChangeEvent<HTMLInputElement>) {
    onFiltersChange({ ...filters, search: event.currentTarget.value });
  }

  /** Applies a status filter to all records in the preview. */
  function filterOrders(event: ChangeEvent<HTMLSelectElement>) {
    onFiltersChange({ ...filters, status: event.currentTarget.value });
  }

  return (
    <DashboardActionsBar name="sales-channels" className={styles.actions}>
      <NavbarGroup>
        {connected && (
          <>
            <Button
              minimal
              icon="import"
              onClick={actions.preview}
              disabled={disabled}
              data-testId="channel-preview"
            >
              {intl.get('sales_channels.preview')}
            </Button>
            <Button
              minimal
              icon="settings"
              onClick={actions.mappings}
              disabled={disabled}
              data-testId="channel-mappings"
            >
              {intl.get('sales_channels.mappings')}
            </Button>
          </>
        )}
        {channel.status === 'paused' && (
          <Button
            minimal
            icon="play"
            disabled={disabled}
            onClick={actions.togglePause}
          >
            {intl.get('sales_channels.resume')}
          </Button>
        )}
        {channel.status === 'disconnected' && (
          <Button
            minimal
            icon="link"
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
            <NavbarDivider />
            <DashboardRowsHeightButton
              value={tableSize}
              onChange={onTableSizeChange}
            />
          </>
        )}
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        {hasOrders && (
          <div className={styles.filters}>
            <HTMLSelect
              value={filters.status}
              aria-label={intl.get('sales_channels.status')}
              onChange={filterOrders}
              options={statuses.map(statusOption)}
            />
            <InputGroup
              leftIcon="search"
              type="search"
              placeholder={intl.get('sales_channels.search')}
              aria-label={intl.get('sales_channels.search')}
              value={filters.search}
              onChange={searchOrders}
            />
          </div>
        )}
        {channel.status !== 'disconnected' && (
          <Popover
            minimal
            placement="bottom-end"
            content={
              <Menu>
                <MenuItem
                  icon="link"
                  onClick={actions.connect}
                  text={intl.get('sales_channels.reconnect')}
                  disabled={cannotAuthorize}
                />
                {connected && (
                  <MenuItem
                    icon="pause"
                    onClick={actions.togglePause}
                    text={intl.get('sales_channels.pause')}
                  />
                )}
                <MenuItem
                  icon="unlink"
                  intent={Intent.DANGER}
                  onClick={actions.disconnect}
                  text={intl.get('sales_channels.disconnect')}
                />
              </Menu>
            }
          >
            <Button
              minimal
              icon="more"
              aria-label={intl.get('sales_channels.settings')}
              disabled={busy}
              data-testId="channel-settings"
            />
          </Popover>
        )}
        <NavbarDivider />
        <Button
          minimal
          icon="refresh"
          aria-label={intl.get('refresh')}
          disabled={busy}
          loading={fetching}
          onClick={actions.refresh}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}
