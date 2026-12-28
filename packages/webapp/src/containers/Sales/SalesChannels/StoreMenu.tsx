import { Intent, Menu, MenuItem } from '@blueprintjs/core';
import {
  CircleInfoIcon,
  GearIcon,
  LinkIcon,
  LinkSlashIcon,
  ListIcon,
  PauseIcon,
  PlayIcon,
} from '@blueprintjs/icons/next';
import intl from 'react-intl-universal';
import type { Connection } from '@/hooks/query/sales-channels/queries';

export type StoreCommand =
  | 'connect'
  | 'disconnect'
  | 'preferences'
  | 'mappings'
  | 'togglePause';

/**
 * Uses the same settings and connection rules in the register and directory.
 */
export function StoreMenu({
  status,
  disabled,
  cannotAuthorize,
  actions,
  view,
  showStatus,
}: {
  status: Connection['status'];
  disabled: boolean;
  cannotAuthorize: boolean;
  actions: Record<StoreCommand, () => void>;
  view?: () => void;
  showStatus?: () => void;
}) {
  const connected = status === 'connected';
  return (
    <Menu>
      {view && (
        <MenuItem
          icon={<ListIcon />}
          text={intl.get('sales_channels.view_transactions')}
          onClick={view}
        />
      )}
      {showStatus && (
        <MenuItem
          icon={<CircleInfoIcon />}
          text={intl.get('sales_channels.connection_status')}
          onClick={showStatus}
        />
      )}
      {status !== 'disconnected' && (
        <MenuItem
          icon={<GearIcon />}
          onClick={actions.preferences}
          text={intl.get('sales_channels.preferences')}
          disabled={disabled}
        />
      )}
      {connected && (
        <MenuItem
          icon={<GearIcon />}
          onClick={actions.mappings}
          text={intl.get('sales_channels.mappings')}
          disabled={disabled}
        />
      )}
      <MenuItem
        icon={<LinkIcon />}
        onClick={actions.connect}
        text={intl.get('sales_channels.reconnect')}
        disabled={cannotAuthorize}
      />
      {connected && (
        <MenuItem
          icon={<PauseIcon />}
          onClick={actions.togglePause}
          text={intl.get('sales_channels.pause')}
        />
      )}
      {view && status === 'paused' && (
        <MenuItem
          icon={<PlayIcon />}
          disabled={disabled}
          onClick={actions.togglePause}
          text={intl.get('sales_channels.resume')}
        />
      )}
      {status !== 'disconnected' && (
        <MenuItem
          icon={<LinkSlashIcon />}
          intent={Intent.DANGER}
          onClick={actions.disconnect}
          text={intl.get('sales_channels.disconnect')}
        />
      )}
    </Menu>
  );
}
