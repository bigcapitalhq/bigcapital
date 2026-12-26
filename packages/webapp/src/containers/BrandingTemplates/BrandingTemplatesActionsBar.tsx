import { Button, NavbarGroup, Intent } from '@blueprintjs/core';
import { PlusIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React, { useMemo } from 'react';
import {
  getButtonLabelFromResource,
  getCustomizeDrawerNameFromResource,
} from './_utils';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import { DrawerActionsBar } from '@/components';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';

/**
 * Account drawer action bar.
 */
function BrandingTemplateActionsBarRoot({
  openDrawer,
}: WithDrawerActionsProps) {
  const {
    payload: { resource },
  } = useDrawerContext();

  // Handle new child button click.
  const handleCreateBtnClick = () => {
    const drawerResource = getCustomizeDrawerNameFromResource(resource);
    openDrawer(drawerResource);
  };
  const label = useMemo(() => getButtonLabelFromResource(resource), [resource]);

  return (
    <DrawerActionsBar>
      <NavbarGroup>
        <Button
          intent={Intent.PRIMARY}
          icon={<PlusIcon />}
          onClick={handleCreateBtnClick}
          minimal
        >
          {label}
        </Button>
      </NavbarGroup>
    </DrawerActionsBar>
  );
}
export const BrandingTemplateActionsBar = FF.pipe(
  BrandingTemplateActionsBarRoot,
  withDrawerActions,
);
