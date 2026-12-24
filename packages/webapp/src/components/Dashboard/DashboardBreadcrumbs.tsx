import { Menu, Popover, MenuItem, Classes } from '@blueprintjs/core';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { useDashboardBreadcrumbs } from './useDashboardBreadcrumbs';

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
              icon={'folder-close'}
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
      />
    </Popover>
  );
}

export default DashboardBreadcrumbs;
