import {
  Menu,
  MenuItem,
  MenuDivider,
  Button,
  Classes,
  Popover,
  Position,
} from '@blueprintjs/core';
import { CheckIcon, ClipboardIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { UpgradeToGoMenuItem } from './UpgradeToGoMenuItem';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import { FormattedMessage as T } from '@/components';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { useAuthenticatedAccount } from '@/hooks/query';
import { useAuthActions, useAuthOrganizationId } from '@/hooks/state';
import { useClipboard } from '@/hooks/utils/useClipboard';
import { firstLettersArgs } from '@/utils';

/**
 * Dashboard topbar user.
 */
function DashboardTopbarUser({
  // #withDialogActions
  openDialog,
}: Pick<WithDialogActionsProps, 'openDialog'>) {
  const history = useHistory();
  const { setLogout } = useAuthActions();

  // Retrieve authenticated user information.
  const { data: user } = useAuthenticatedAccount();
  const organizationId = useAuthOrganizationId();
  const clipboard = useClipboard();

  /** Copies only the active organization's ID. */
  const copyOrganizationId = () => {
    if (organizationId) {
      clipboard.copy(organizationId);
    }
  };

  /** Signs the current user out. */
  const onClickLogout = () => {
    setLogout();
  };

  /** Opens the keyboard shortcuts dialog. */
  const onKeyboardShortcut = () => {
    openDialog('keyboard-shortcuts');
  };

  return (
    <Popover
      content={
        <Menu className={'menu--logged-user-dropdown'}>
          <li role="none" className="person">
            {user.firstName} {user.lastName}
          </li>
          {organizationId && (
            <MenuItem
              className="org"
              textClassName={Classes.TEXT_MUTED}
              multiline
              text={
                <>
                  <T id="organization_id" />: {organizationId}
                </>
              }
              title={intl.get('copy_organization_id')}
              labelElement={
                clipboard.copied ? (
                  <CheckIcon size={12} />
                ) : (
                  <ClipboardIcon size={12} />
                )
              }
              onClick={copyOrganizationId}
              shouldDismissPopover={false}
            />
          )}
          <MenuDivider />
          <MenuItem
            text={<T id={'keyboard_shortcuts'} />}
            onClick={onKeyboardShortcut}
          />
          <MenuItem
            text={<T id={'preferences'} />}
            onClick={() => history.push('/preferences')}
          />
          <MenuItem text={<T id={'logout'} />} onClick={onClickLogout} />
          <UpgradeToGoMenuItem />
        </Menu>
      }
      position={Position.BOTTOM}
    >
      <Button>
        <div className="user-text">
          {firstLettersArgs(user.firstName, user.lastName)}
        </div>
      </Button>
    </Popover>
  );
}
export default FF.pipe(DashboardTopbarUser, withDialogActions);
