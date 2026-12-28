import { Intent } from '@blueprintjs/core';
import React, { useEffect } from 'react';
import intl from 'react-intl-universal';
import { DashboardAbilityProvider, AppToaster } from '../../components';
import { AppBootError, SplashScreen } from './SplashScreen';
import { useDashboardMeta } from '@/hooks/query';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import {
  InteractionContext,
  useInteractionSender,
} from '@/hooks/useTrackInteraction';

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
  const {
    isPending,
    isLoadingError,
    isSuccess,
    data: meta,
  } = useDashboardMeta();
  const track = useInteractionSender(meta?.analyticsEnabled === true);
  const organizationId = useAuthOrganizationId();

  useEffect(
    /** Confirm the requested destination loaded successfully before counting a switch. */
    () => {
      if (!isSuccess) return;
      const target = sessionStorage.getItem('switchedWorkspaceId');
      if (!target) return;
      sessionStorage.removeItem('switchedWorkspaceId');
      if (target === organizationId) track('Workspace switched');
    },
    [isSuccess, organizationId, track],
  );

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
  return (
    <InteractionContext.Provider value={track}>
      <DashboardAbilityProvider>{children}</DashboardAbilityProvider>
    </InteractionContext.Provider>
  );
}
