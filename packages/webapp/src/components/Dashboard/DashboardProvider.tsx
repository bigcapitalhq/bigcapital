import { Intent } from '@blueprintjs/core';
import React, { useEffect } from 'react';
import intl from 'react-intl-universal';
import { DashboardAbilityProvider, AppToaster } from '../../components';
import { AppBootError, SplashScreen } from './SplashScreen';
import { useDashboardMeta } from '@/hooks/query';

interface DashboardProviderProps {
  children?: React.ReactNode;
}

/**
 * Dashboard provider.
 */
export default function DashboardProvider({
  children,
}: DashboardProviderProps) {
  // Fetch dashboard metadata before mounting the dashboard and its permissions.
  const { isPending, isLoadingError } = useDashboardMeta();

  // Show toast when user has switched workspaces
  useEffect(() => {
    const switchedWorkspaceName = sessionStorage.getItem(
      'switchedWorkspaceName',
    );
    if (switchedWorkspaceName) {
      AppToaster.show({
        message: intl.get('workspace.switched_successfully', {
          name: switchedWorkspaceName,
        }),
        intent: Intent.SUCCESS,
      });
      sessionStorage.removeItem('switchedWorkspaceName');
    }
  }, []);

  // Display the splash while the initial dashboard metadata request is pending.
  if (isPending) {
    return <SplashScreen />;
  }
  if (isLoadingError) {
    return <AppBootError />;
  }
  return <DashboardAbilityProvider>{children}</DashboardAbilityProvider>;
}
