import { NonIdealState } from '@blueprintjs/core';
import React from 'react';
import intl from 'react-intl-universal';
import { Redirect, Route, Switch } from 'react-router-dom';
import DashboardPage from './DashboardPage';
import { DashboardPageContent } from './DashboardPageContent';
import { useFeatureCan } from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';
import { getDashboardRoutes } from '@/routes/dashboard';

export interface DashboardRoute {
  path: string;
  component: React.ComponentType;
  name?: string;
  pageTitle?: string;
  hint?: string;
  backLink?: boolean | string;
  sidebarExpand?: boolean;
  defaultSearchResource?: string;
  exact?: boolean;
  feature?: string;
  permissions?: Array<{ ability: string; subject: string }>;
}

function DashboardAccessDenied() {
  return (
    <DashboardPageContent>
      <NonIdealState
        title={intl.get('global_error.you_dont_have_permissions')}
      />
    </DashboardPageContent>
  );
}

/**
 * Dashboard inner route content.
 */
function DashboardContentRouteContent({ route }: { route: DashboardRoute }) {
  const ability = useAbilityContext();
  const canAccess =
    route.permissions?.every(({ ability: action, subject }) =>
      ability.can(action, subject),
    ) ?? true;

  return (
    <DashboardPage
      name={route.name}
      Component={canAccess ? route.component : DashboardAccessDenied}
      pageTitle={route.pageTitle}
      backLink={route.backLink}
      hint={route.hint}
      sidebarExpand={route.sidebarExpand}
      defaultSearchResource={route.defaultSearchResource}
    />
  );
}

/**
 * Dashboard content route.
 */
export default function DashboardContentRoute() {
  const { featureCan } = useFeatureCan();
  const routes = (getDashboardRoutes() as DashboardRoute[]).filter(
    (route) => !route.feature || featureCan(route.feature),
  );

  return (
    <Route path="/">
      <Switch>
        <Route
          path="/cashflow-accounts"
          render={({ location, match }) => (
            <Redirect
              to={{
                ...location,
                pathname: location.pathname.replace(
                  match.url,
                  '/bank-accounts',
                ),
              }}
            />
          )}
        />
        {routes.map((route, index) => (
          <Route exact={route.exact} key={index} path={`${route.path}`}>
            <DashboardContentRouteContent route={route} />
          </Route>
        ))}
      </Switch>
    </Route>
  );
}
