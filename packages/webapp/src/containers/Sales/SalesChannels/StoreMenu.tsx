import { Intent, Menu, MenuItem } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import type { Connection } from '@/hooks/query/sales-channels/queries';

export type StoreCommand =
  | 'connect'
  | 'disconnect'
  | 'preferences'
  | 'mappings'
  | 'togglePause';

/** Uses the same settings and connection rules in the register and directory. */
export function StoreMenu({
  status,
  disabled,
  cannotAuthorize,
  actions,
  view,
}: {
  status: Connection['status'];
  disabled: boolean;
  cannotAuthorize: boolean;
  actions: Record<StoreCommand, () => void>;
  view?: () => void;
}) {
  const connected = status === 'connected';
  return (
    <Menu>
      {view && (
        <MenuItem
          icon="list"
          text={intl.get('sales_channels.view_transactions')}
          onClick={view}
        />
      )}
      {status !== 'disconnected' && (
        <MenuItem
          icon="cog"
          onClick={actions.preferences}
          text={intl.get('sales_channels.preferences')}
          disabled={disabled}
        />
      )}
      {connected && (
        <MenuItem
          icon="settings"
          onClick={actions.mappings}
          text={intl.get('sales_channels.mappings')}
          disabled={disabled}
        />
      )}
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
      {view && status === 'paused' && (
        <MenuItem
          icon="play"
          disabled={disabled}
          onClick={actions.togglePause}
          text={intl.get('sales_channels.resume')}
        />
      )}
      {status !== 'disconnected' && (
        <MenuItem
          icon="unlink"
          intent={Intent.DANGER}
          onClick={actions.disconnect}
          text={intl.get('sales_channels.disconnect')}
        />
      )}
    </Menu>
  );
}
