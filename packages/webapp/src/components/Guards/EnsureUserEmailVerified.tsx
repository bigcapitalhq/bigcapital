import React from 'react';
import { Redirect } from 'react-router-dom';
import BigcapitalLoading from '../Dashboard/BigcapitalLoading';
import DashboardErrorBoundary from '../Dashboard/DashboardErrorBoundary';
import { useAuthenticatedAccount } from '@/hooks/query/users';

interface EnsureUserEmailVerifiedProps {
  children: React.ReactNode;
  redirectTo?: string;
}

/**
 * Waits for the account's verification status before mounting private pages.
 * If not verified, redirects to the email verification page.
 */
export function EnsureUserEmailVerified({
  children,
  redirectTo = '/auth/register/verify',
}: EnsureUserEmailVerifiedProps) {
  const { data: account, isPending } = useAuthenticatedAccount();

  if (isPending) return <BigcapitalLoading />;
  if (account.verified == null) return <DashboardErrorBoundary />;
  if (!account.verified) {
    return <Redirect to={{ pathname: redirectTo }} />;
  }
  return <>{children}</>;
}
