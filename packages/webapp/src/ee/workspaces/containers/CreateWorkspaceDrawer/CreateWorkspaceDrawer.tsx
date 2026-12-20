import { Position } from '@blueprintjs/core';
import styled from '@xstyled/emotion';
import * as FF from 'fp-ts/function';
import React from 'react';
import { CreateWorkspaceDrawerContent } from './CreateWorkspaceDrawerContent';
import { Drawer, DrawerSuspense } from '@/components';
import { NS } from '@/constants/classes';
import { Features } from '@/constants/features';
import { withDrawers, WithDrawersProps } from '@/containers/Drawer/withDrawers';
import { useFeatureCan } from '@/hooks/state/feature';

const CreateWorkspaceDrawerContainer = styled(Drawer)`
  max-height: 100dvh;

  @media (max-width: 520px) {
    --workspace-drawer-height: 100dvh;
  }

  .${NS}-drawer-header {
    padding-inline: 20px 5px;
  }

  &.${NS}-drawer.${NS}-dark, .${NS}-dark &.${NS}-drawer {
    background-color: var(--color-dark-gray1);
  }
`;

/**
 * Create workspace drawer.
 */
function CreateWorkspaceDrawerRoot({
  name,
  // #withDrawer
  isOpen,
  payload,
}: WithDrawersProps & { name: string }) {
  const { featureCan } = useFeatureCan();
  if (!featureCan(Features.Workspaces)) return null;

  return (
    <CreateWorkspaceDrawerContainer
      isOpen={isOpen}
      name={name}
      size="var(--workspace-drawer-height, 700px)"
      position={Position.TOP}
      payload={payload}
    >
      <DrawerSuspense>
        <CreateWorkspaceDrawerContent />
      </DrawerSuspense>
    </CreateWorkspaceDrawerContainer>
  );
}

export const CreateWorkspaceDrawer = FF.pipe(
  CreateWorkspaceDrawerRoot,
  withDrawers(),
);
