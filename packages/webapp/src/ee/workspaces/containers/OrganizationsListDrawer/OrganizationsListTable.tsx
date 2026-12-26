import {
  Button,
  Intent,
  Tooltip,
  Position,
  Popover,
  Menu,
  MenuItem,
  MenuDivider,
} from '@blueprintjs/core';
import {
  ArrowRightIcon,
  CheckIcon,
  CircleSlashIcon,
  DotsThreeIcon,
  StarIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import { x } from '@xstyled/emotion';
import styled from '@xstyled/emotion';
import * as FF from 'fp-ts/function';
import React, { useState, useMemo, useCallback } from 'react';
import intl from 'react-intl-universal';
import { OrganizationsListWorkspaceCell } from './OrganizationsListWorkspaceCell';
import type { Workspace } from '@bigcapital/sdk-ts';
import { DataTable, TableSkeletonRows, AppToaster } from '@/components';
import { DialogsName } from '@/constants/dialogs';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { WorkspaceSwitchingOverlay } from '@/ee/workspaces/components/WorkspaceSwitchingOverlay';
import { useSetDefaultWorkspace } from '@/ee/workspaces/hooks/query';
import { useSwitchOrganization } from '@/ee/workspaces/hooks/useSwitchOrganization';
import { useAuthOrganizationId } from '@/hooks/state';

/**
 * Organizations list table component.
 */
function OrganizationsListTable({
  workspaces,
  isLoading,
  onClose,
  openDialog,
}: {
  workspaces: Workspace[];
  isLoading: boolean;
  onClose: () => void;
  openDialog: (name: string, payload?: Record<string, unknown>) => void;
}) {
  const activeOrganizationId = useAuthOrganizationId();
  const switchOrganization = useSwitchOrganization();
  const setDefaultWorkspace = useSetDefaultWorkspace();
  const [switchingWorkspaceName, setSwitchingWorkspaceName] = useState<
    string | null
  >(null);

  const handleSwitchWorkspace = useCallback(
    (organizationId: string, workspaceName: string) => {
      if (organizationId === activeOrganizationId) {
        return;
      }
      setSwitchingWorkspaceName(workspaceName);
      onClose();
      setTimeout(() => {
        switchOrganization(organizationId, workspaceName);
      }, 350);
    },
    [activeOrganizationId, switchOrganization, onClose],
  );

  const handleSetDefault = useCallback(
    (organizationId: string) => {
      setDefaultWorkspace.mutateAsync({ organizationId }).then(() => {
        AppToaster.show({
          message: intl.get('workspaces.default_workspace_set_successfully', {
            fallback: 'Default workspace has been set successfully',
          }),
          intent: Intent.SUCCESS,
        });
      });
    },
    [setDefaultWorkspace],
  );

  const handleDeleteWorkspace = useCallback(
    (workspace: Workspace) => {
      openDialog(DialogsName.WorkspaceDelete, {
        organizationId: workspace.organizationId,
        workspaceName: workspace.metadata?.name || workspace.organizationId,
      });
    },
    [openDialog],
  );

  const handleInactivateWorkspace = useCallback(
    (workspace: Workspace) => {
      openDialog(DialogsName.WorkspaceInactivate, {
        organizationId: workspace.organizationId,
        workspaceName: workspace.metadata?.name || workspace.organizationId,
        isActive: workspace.isActive,
      });
    },
    [openDialog],
  );

  const columns = useMemo(
    () => [
      {
        Header: intl.get('workspaces.column_workspace', {
          fallback: 'Workspace',
        }),
        accessor: 'metadata.name',
        width: 320,
        Cell: ({ row }: { row: { original: Workspace } }) => (
          <OrganizationsListWorkspaceCell
            workspace={row.original}
            activeOrganizationId={activeOrganizationId}
          />
        ),
      },
      {
        id: 'assets',
        Header: intl.get('workspaces.column_assets', { fallback: 'Assets' }),
        accessor: 'formattedTotalAssets',
        Cell: ({ value }: { value?: string }) => value || '-',
        align: 'right',
        width: 100,
      },
      {
        id: 'liabilities',
        Header: intl.get('workspaces.column_liabilities', {
          fallback: 'Liabilities',
        }),
        accessor: 'formattedTotalLiabilities',
        Cell: ({ value }: { value?: string }) => value || '-',
        align: 'right',
        width: 100,
      },
      {
        Header: '',
        accessor: 'actions',
        width: 120,
        disableSortBy: true,
        Cell: ({ row }: { row: { original: Workspace } }) => {
          const workspace = row.original;
          const workspaceName =
            workspace.metadata?.name || workspace.organizationId;
          const isCurrentOrganization =
            workspace.organizationId === activeOrganizationId;
          const isDisabled =
            !workspace.isReady ||
            workspace.isBuildRunning ||
            workspace.isDeleting;
          const isOwner = workspace.role === 'owner';
          const canSwitch =
            !isCurrentOrganization && !isDisabled && workspace.isActive;
          const defaultDisabled =
            !workspace.isReady ||
            workspace.isBuildRunning ||
            !workspace.isActive ||
            workspace.isDefault;
          const canSetDefaultInMenu = !workspace.isDefault && !defaultDisabled;

          const menuContent = isOwner ? (
            <Menu>
              {canSetDefaultInMenu && (
                <MenuItem
                  text={intl.get('workspaces.set_as_default', {
                    fallback: 'Set as default',
                  })}
                  icon={<StarIcon />}
                  onClick={() => handleSetDefault(workspace.organizationId)}
                />
              )}
              <MenuItem
                text={
                  workspace.isActive
                    ? intl.get('workspaces.inactivate_workspace', {
                        fallback: 'Inactivate Workspace',
                      })
                    : intl.get('workspaces.activate_workspace', {
                        fallback: 'Activate Workspace',
                      })
                }
                icon={workspace.isActive ? <CircleSlashIcon /> : <CheckIcon />}
                disabled={isDisabled}
                onClick={() =>
                  !isDisabled && handleInactivateWorkspace(workspace)
                }
              />
              <MenuDivider />
              <MenuItem
                text={intl.get('workspaces.delete_workspace', {
                  fallback: 'Delete Workspace',
                })}
                icon={<TrashIcon />}
                disabled={isDisabled}
                intent={Intent.DANGER}
                onClick={() => !isDisabled && handleDeleteWorkspace(workspace)}
              />
            </Menu>
          ) : undefined;

          return (
            <x.div
              display="flex"
              alignItems="center"
              justifyContent="flex-end"
              gap="6px"
            >
              {!isCurrentOrganization && (
                <Tooltip
                  content={`Switch to ${workspaceName}`}
                  position={Position.TOP}
                >
                  <Button
                    type="button"
                    small
                    disabled={!canSwitch}
                    onClick={() =>
                      handleSwitchWorkspace(
                        workspace.organizationId,
                        workspaceName,
                      )
                    }
                    icon={<ArrowRightIcon size={18} />}
                  />
                </Tooltip>
              )}
              {isOwner && (
                <Popover
                  content={menuContent}
                  position={Position.BOTTOM_RIGHT}
                  rootBoundary="viewport"
                >
                  <Button
                    type="button"
                    small
                    disabled={isDisabled}
                    icon={<DotsThreeIcon />}
                  />
                </Popover>
              )}
            </x.div>
          );
        },
      },
    ],
    [
      activeOrganizationId,
      handleSwitchWorkspace,
      handleSetDefault,
      handleDeleteWorkspace,
      handleInactivateWorkspace,
    ],
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={workspaces}
        loading={isLoading}
        headerLoading={isLoading}
        progressBarLoading={isLoading}
        TableLoadingRenderer={TableSkeletonRows}
        noInitialFetch={true}
        manualPagination={false}
        hidePaginationNoPages={true}
        pagination={false}
        className="organizations-list-table"
      />
      {switchingWorkspaceName && (
        <WorkspaceSwitchingOverlay workspaceName={switchingWorkspaceName} />
      )}
    </>
  );
}

export default FF.pipe(OrganizationsListTable, withDialogActions);
