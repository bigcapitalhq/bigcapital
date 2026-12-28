import React from 'react';
import { useApplicationBoot } from './DashboardBoot';
import { AppBootError, SplashScreen } from './SplashScreen';
import { useAuthMetadata } from '@/hooks/query/authentication';

interface PrivatePagesProviderProps {
  children?: React.ReactNode;
}

/**
 * Private pages provider.
 */
export function PrivatePagesProvider({ children }: PrivatePagesProviderProps) {
  const app = useApplicationBoot();
  const auth = useAuthMetadata();

  if (app.isError || auth.isLoadingError) {
    return <AppBootError />;
  }
  if (app.isLoading || auth.isPending) {
    return <SplashScreen />;
  }

  return <>{children}</>;
}
