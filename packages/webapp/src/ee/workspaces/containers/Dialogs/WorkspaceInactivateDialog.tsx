import { Button, Classes, Dialog, Intent, Callout } from '@blueprintjs/core';
import { ArrowsCwIcon, TriangleExclamationIcon } from '@blueprintjs/icons/next';
import { x } from '@xstyled/emotion';
import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
import {
  FormattedHTMLMessage,
  FormattedMessage as T,
  AppToaster,
} from '@/components';
import withDialogRedux, {
  DialogBaseProps,
} from '@/components/DialogReduxConnect';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import {
  useInactivateWorkspace,
  useActivateWorkspace,
} from '@/ee/workspaces/hooks/query';

type WorkspaceInactivateDialogPayload = {
  organizationId?: string;
  workspaceName?: string;
  isActive?: boolean;
};

/**
 * Confirm the requested change to workspace access.
 */
function WorkspaceInactivateDialog({
  dialogName,
  isOpen,
  payload: { organizationId, workspaceName, isActive } = {},

  // #withDialogActions
  closeDialog,
}: { dialogName: string } & Omit<DialogBaseProps, 'payload'> & {
    payload?: WorkspaceInactivateDialogPayload;
  } & WithDialogActionsProps) {
  const { mutateAsync: inactivateWorkspace, isPending: isInactivating } =
    useInactivateWorkspace();
  const { mutateAsync: activateWorkspace, isPending: isActivating } =
    useActivateWorkspace();

  const isLoading = isInactivating || isActivating;
  const isInactivateAction = isActive !== false;

  const handleCancel = () => {
    closeDialog(dialogName);
  };

  const handleConfirm = () => {
    if (!organizationId) {
      return;
    }
    const action = isInactivateAction ? inactivateWorkspace : activateWorkspace;
    const successMessage = isInactivateAction
      ? intl.get('workspaces.workspace_inactivated_successfully', {
          fallback: 'Workspace has been inactivated',
        })
      : intl.get('workspaces.workspace_activated_successfully', {
          fallback: 'Workspace has been reactivated',
        });
    const errorMessage = isInactivateAction
      ? intl.get('workspaces.cannot_inactivate_workspace', {
          fallback: 'Cannot inactivate workspace',
        })
      : intl.get('workspaces.cannot_activate_workspace', {
          fallback: 'Cannot activate workspace',
        });

    action(organizationId)
      .then(() => {
        AppToaster.show({
          message: successMessage,
          intent: Intent.SUCCESS,
        });
        closeDialog(dialogName);
      })
      .catch((error) => {
        const message =
          error?.response?.data?.errors?.[0]?.message || errorMessage;
        AppToaster.show({
          message,
          intent: Intent.DANGER,
        });
        closeDialog(dialogName);
      });
  };

  const title = isInactivateAction
    ? intl.get('workspaces.inactivate_workspace', {
        fallback: 'Inactivate Workspace',
      })
    : intl.get('workspaces.activate_workspace', {
        fallback: 'Activate Workspace',
      });

  const confirmationKey = isInactivateAction
    ? 'workspaces.inactivate_workspace_confirmation'
    : 'workspaces.activate_workspace_confirmation';

  const confirmationFallback = isInactivateAction
    ? "Are you sure you want to inactivate <b>{name}</b>? No one will be able to sign in until it's reactivated."
    : 'Reactivate <b>{name}</b>? Users will be able to sign in again.';

  const intent = isInactivateAction ? Intent.WARNING : Intent.SUCCESS;

  return (
    <Dialog
      title={title}
      isOpen={isOpen}
      onClose={handleCancel}
      canEscapeKeyClose={!isLoading}
      canOutsideClickClose={!isLoading}
      className="workspace-inactivate-dialog"
    >
      <div className={Classes.DIALOG_BODY}>
        <Callout
          intent={intent}
          icon={
            isInactivateAction ? <TriangleExclamationIcon /> : <ArrowsCwIcon />
          }
        >
          <FormattedHTMLMessage
            id={confirmationKey}
            values={{ name: workspaceName || organizationId }}
            defaultMessage={confirmationFallback}
          />
        </Callout>

        {isInactivateAction && (
          <x.div pl={2} mt={4}>
            <p>
              {intl.get('workspaces.inactivate_workspace_details', {
                fallback: 'Inactivating this workspace will:',
              })}
            </p>
            <x.ul pl={8}>
              <x.li mb={1}>
                {intl.get('workspaces.inactivate_workspace_effect_1', {
                  fallback: 'Prevent all users from signing in',
                })}
              </x.li>
              <x.li mb={1}>
                {intl.get('workspaces.inactivate_workspace_effect_2', {
                  fallback: 'Preserve all data and settings',
                })}
              </x.li>
              <x.li mb={1}>
                {intl.get('workspaces.inactivate_workspace_effect_3', {
                  fallback: 'Allow reactivation at any time',
                })}
              </x.li>
            </x.ul>
          </x.div>
        )}
      </div>

      <div className={Classes.DIALOG_FOOTER}>
        <div className={Classes.DIALOG_FOOTER_ACTIONS}>
          <Button onClick={handleCancel} disabled={isLoading}>
            <T id={'cancel'} />
          </Button>

          <Button intent={intent} onClick={handleConfirm} loading={isLoading}>
            {isInactivateAction
              ? intl.get('workspaces.inactivate_workspace', {
                  fallback: 'Inactivate',
                })
              : intl.get('workspaces.activate_workspace', {
                  fallback: 'Activate',
                })}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export default FF.pipe(
  WorkspaceInactivateDialog,
  withDialogActions,
  withDialogRedux(),
);
