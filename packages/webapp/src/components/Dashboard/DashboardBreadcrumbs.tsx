import { Menu, Popover, MenuItem, Classes } from '@blueprintjs/core';
import { DotsThreeIcon, FolderIcon } from '@blueprintjs/icons/next';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { useDashboardBreadcrumbs } from './useDashboardBreadcrumbs';

/**
 * Shows the current route's breadcrumbs in the dashboard topbar menu.
 */
function DashboardBreadcrumbs() {
  const history = useHistory();
  const breadcrumbs = useDashboardBreadcrumbs();

  return (
    <Popover
      placement="bottom-start"
      content={
        <Menu>
          {breadcrumbs.map(({ breadcrumb, match }) => (
            <MenuItem
              key={match.url}
              icon={<FolderIcon />}
              text={breadcrumb}
              onClick={() => history.push(match.url)}
            />
          ))}
        </Menu>
      }
    >
      <button
        type="button"
        aria-label="Breadcrumbs"
        className={Classes.BREADCRUMBS_COLLAPSED}
      >
        <DotsThreeIcon />
      </button>
    </Popover>
  );
}

export default DashboardBreadcrumbs;
