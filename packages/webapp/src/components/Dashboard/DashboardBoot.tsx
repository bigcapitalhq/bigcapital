import React from 'react';
import { useAppIntlContext } from '../AppIntlProvider';
import { useWhen } from '@/hooks';
import { useAuthenticatedAccount, useCurrentOrganization } from '@/hooks/query';
import { setCookie, getCookie } from '@/utils';

/**
 * Tracks the initial organization and account requests and synchronizes the locale.
 */
export function useApplicationBoot() {
  // Fetches the current user's organization.
  const {
    isSuccess: isCurrentOrganizationSuccess,
    isPending: isOrgLoading,
    isLoadingError: isOrgError,
    data: organization,
  } = useCurrentOrganization();

  // Authenticated user.
  const {
    isSuccess: isAuthUserSuccess,
    isPending: isAuthUserLoading,
    isLoadingError: isAuthUserError,
  } = useAuthenticatedAccount();

  // Compare the initial locale cookie with the language the app actually loaded.
  const { currentLocale } = useAppIntlContext();
  const language = organization?.metadata?.language;

  // Is the dashboard booted.
  const isBooted = React.useRef(false);

  // Syncs the organization language with the locale cookie.
  React.useEffect(() => {
    // Can't continue if the organization metadata is not loaded yet.
    if (!language) {
      return;
    }
    const localeCookie = getCookie('locale');
    setCookie('locale', language);

    // Can't continue if the organization is already booted.
    if (isBooted.current) {
      return;
    }
    // Reboot only if the organization needs a different language bundle.
    if (localeCookie !== language && currentLocale !== language) {
      window.location.reload();
    }
  }, [currentLocale, language]);

  // Mark the initial boot complete when both requests succeed.
  useWhen(isAuthUserSuccess && isCurrentOrganizationSuccess, () => {
    isBooted.current = true;
  });

  // Keep the splash until both the organization and authenticated user are ready.
  // Deriving this from the requests resets loading on unmount without extra cleanup.
  return {
    isLoading: isOrgLoading || isAuthUserLoading,
    isError: isOrgError || isAuthUserError,
  };
}
