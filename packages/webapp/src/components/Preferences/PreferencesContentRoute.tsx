// @ts-nocheck
import React, { Suspense } from 'react';
import { Route, Switch } from 'react-router-dom';
import { Box } from '../Layout';
import { ContentLoading } from '@/components/Loading';
import { useFeatureCan } from '@/hooks/state';
import { getPreferenceRoutes } from '@/routes/preferences';

export default function DashboardContentRoute() {
  const { featureCan } = useFeatureCan();
  const preferencesRoutes = getPreferenceRoutes().filter(
    (route) => !route.feature || featureCan(route.feature),
  );

  return (
    <Route pathname="/preferences">
      <Suspense
        fallback={
          <Box style={{ padding: 20 }}>
            <ContentLoading />
          </Box>
        }
      >
        <Switch>
          {preferencesRoutes.map((route, index) => (
            <Route
              key={index}
              path={`${route.path}`}
              exact={route.exact}
              component={route.component}
            />
          ))}
        </Switch>
      </Suspense>
    </Route>
  );
}
