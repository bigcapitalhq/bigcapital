import { useMemo } from 'react';
import { getBreadcrumbs } from 'react-router-breadcrumbs-hoc';
import { useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useFeatureCan } from '@/hooks/state';
import { getDashboardRoutes } from '@/routes/dashboard';

export interface DashboardBreadcrumbItem {
  breadcrumb: ReactNode;
  match: { url: string };
}

interface DashboardBreadcrumbRoute {
  path: string;
  pageTitle?: string;
  breadcrumb?: string;
  feature?: string;
}

/**
 * Normalizes the given path by removing trailing slashes.
 */
const normalizePath = (path: string): string => {
  return path.replace(/\/+$/, '') || '/';
};

/**
 * Retrieves the dashboard breadcrumb items based on the current location and
 * the dashboard routes config.
 */
export const useDashboardBreadcrumbs = (): DashboardBreadcrumbItem[] => {
  const { pathname } = useLocation();
  const { featureCan } = useFeatureCan();
  const normalizedPathname = normalizePath(pathname);

  const routes = useMemo(() => {
    return (getDashboardRoutes() as DashboardBreadcrumbRoute[])
      .filter(({ feature, path }) => {
        return !path.includes('?') && (!feature || featureCan(feature));
      })
      .map(({ path, pageTitle, breadcrumb }) => ({
        path: normalizePath(path),
        breadcrumb: pageTitle || breadcrumb,
      }));
  }, [featureCan]);

  return useMemo(() => {
    return getBreadcrumbs({
      routes,
      location: { pathname: normalizedPathname },
      options: { disableDefaults: true },
    }) as unknown as DashboardBreadcrumbItem[];
  }, [routes, normalizedPathname]);
};
