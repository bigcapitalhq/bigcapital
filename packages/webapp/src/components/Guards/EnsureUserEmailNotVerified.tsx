import React from 'react';
import { Redirect } from 'react-router-dom';
import BigcapitalLoading from '../Dashboard/BigcapitalLoading';
import DashboardErrorBoundary from '../Dashboard/DashboardErrorBoundary';
import { useAuthenticatedAccount } from '@/hooks/query/users';

interface EnsureUserEmailNotVerifiedProps {
  children: React.ReactNode;
  redirectTo?: string;
}

/**
 * Shows the pending verification page until the user's email is confirmed.
 * Redirects to the application after verification, including in another tab.
 */
export function EnsureUserEmailNotVerified({
  children,
  redirectTo = '/',
}: EnsureUserEmailNotVerifiedProps) {
  const { data: account, isPending } = useAuthenticatedAccount({
    refetchOnWindowFocus: 'always',
  });

  if (isPending) return <BigcapitalLoading />;
  if (account.verified == null) return <DashboardErrorBoundary />;
  if (account.verified) {
    return <Redirect to={{ pathname: redirectTo }} />;
  }
  return <>{children}</>;
}
