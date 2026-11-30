import { Menu, Popover, MenuItem, Classes } from '@blueprintjs/core';
import React, { useMemo } from 'react';
import { getBreadcrumbs } from 'react-router-breadcrumbs-hoc';
import { useHistory, useLocation } from 'react-router-dom';
import { useFeatureCan } from '@/hooks/state/feature';
import { getDashboardRoutes } from '@/routes/dashboard';

export interface DashboardBreadcrumbItem {
  breadcrumb: React.ReactNode;
  match: { url: string };
}

export default function DashboardBreadcrumbs({
  pageTitle,
}: {
  pageTitle: string;
}) {
  const history = useHistory();
  const { pathname } = useLocation();
  const { featureCan } = useFeatureCan();
  const currentPath = pathname.replace(/\/+$/, '') || '/';
  const routes = useMemo(
    () =>
      getDashboardRoutes()
        .filter(({ feature }) => !feature || featureCan(feature))
        .map(({ path, pageTitle, breadcrumb }) => ({
          path,
          breadcrumb: pageTitle || breadcrumb,
        })),
    [featureCan],
  );
  const breadcrumbs = useMemo(
    () =>
      getBreadcrumbs({
        routes,
        location: { pathname },
        options: { disableDefaults: true },
      }) as unknown as DashboardBreadcrumbItem[],
    [routes, pathname],
  );

  return (
    <Popover
      placement="bottom-start"
      content={
        <Menu>
          {breadcrumbs.map(({ breadcrumb, match }) => (
            <MenuItem
              key={match.url}
              icon={'folder-close'}
              text={
                match.url === currentPath && pageTitle ? pageTitle : breadcrumb
              }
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
