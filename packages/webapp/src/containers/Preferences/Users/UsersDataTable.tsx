import { Intent } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import React, { useCallback } from 'react';
import intl from 'react-intl-universal';
import { ActionsMenu, useUsersListColumns } from './components';
import { useUsersListContext } from './UsersProvider';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import { DataTable, TableSkeletonRows, AppToaster } from '@/components';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { useResendInvitation } from '@/hooks/query';
import { getDisposableEmailError } from '@/utils/account-email-errors';

// See components.tsx — UserRow widens the SDK User with legacy property names.
type UserRow = {
  id: number;
  email: string;
  inviteAcceptedAt?: string;
  fullName?: string;
};

type UsersDataTableInnerProps = Pick<WithDialogActionsProps, 'openDialog'> &
  Pick<WithAlertActionsProps, 'openAlert'>;

interface ResendInvitationError {
  data: { errors: Array<{ type: string }> };
}

/**
 * Users datatable.
 */
function UsersDataTableInner({
  // #withDialogActions
  openDialog,

  // #withAlertActions
  openAlert,
}: UsersDataTableInnerProps) {
  const { mutateAsync: resendInviation } = useResendInvitation();

  // Users list columns.
  const columns = useUsersListColumns();

  // Users list context.
  const { users, isUsersLoading, isUsersFetching } = useUsersListContext();

  // Handle edit user action.
  const handleEditUserAction = useCallback(
    (user: UserRow) => {
      openDialog('user-form', { action: 'edit', userId: user.id });
    },
    [openDialog],
  );
  // Handle inactivate user action.
  const handleInactivateUser = useCallback(
    (user: UserRow) => {
      openAlert('user-inactivate', { userId: user.id });
    },
    [openAlert],
  );
  // Handle activate user action.
  const handleActivateuser = useCallback(
    (user: UserRow) => {
      openAlert('user-activate', { userId: user.id });
    },
    [openAlert],
  );
  // Handle delete user action.
  const handleDeleteUser = useCallback(
    (user: UserRow) => {
      openAlert('user-delete', { userId: user.id });
    },
    [openAlert],
  );
  /**
   * Resends a pending invitation and explains why a resend was rejected.
   */
  const handleResendInvitation = useCallback(
    (user: UserRow) => {
      resendInviation(user.id)
        .then(() => {
          AppToaster.show({
            message: 'User invitation has been re-sent to the user.',
            intent: Intent.SUCCESS,
          });
        })
        .catch((err: ResendInvitationError) => {
          const errors = err?.data?.errors ?? [];
          const emailError = getDisposableEmailError(errors);
          if (emailError) {
            AppToaster.show({ message: emailError, intent: Intent.DANGER });
          } else if (errors.some((e) => e.type === 'INVITE_EMAIL_INVALID')) {
            AppToaster.show({
              message: intl.get('create_workspace.invite.invalid_email'),
              intent: Intent.DANGER,
            });
          } else if (errors.find((e) => e.type === 'USER_RECENTLY_INVITED')) {
            AppToaster.show({
              message:
                'This person was recently invited. No need to invite them again just yet.',
              intent: Intent.WARNING,
            });
          }
        });
    },
    [resendInviation],
  );

  return (
    <DataTable
      columns={columns}
      data={users ?? []}
      loading={isUsersLoading}
      headerLoading={isUsersLoading}
      progressBarLoading={isUsersFetching}
      TableLoadingRenderer={TableSkeletonRows}
      noInitialFetch={true}
      ContextMenu={ActionsMenu}
      payload={{
        onEdit: handleEditUserAction,
        onActivate: handleActivateuser,
        onInactivate: handleInactivateUser,
        onDelete: handleDeleteUser,
        onResendInvitation: handleResendInvitation,
      }}
    />
  );
}

export const UsersDataTable = FF.pipe(
  UsersDataTableInner,
  withAlertActions,
  withDialogActions,
);
