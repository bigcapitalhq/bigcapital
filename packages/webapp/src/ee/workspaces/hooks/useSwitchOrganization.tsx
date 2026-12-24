import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useDispatch } from 'react-redux';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { setOrganizationId } from '@/store/authentication/authentication.actions';
import { setCookie } from '@/utils';

/**
 * Switches the active organization by updating the cookie,
 * Redux state, clearing the query cache, and reloading the app.
 */
export function useSwitchOrganization() {
  const currentOrganizationId = useAuthOrganizationId();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();

  return useCallback(
    /** Remember only a different destination and confirm the switch after boot. */
    (organizationId: string, workspaceName?: string) => {
      if (currentOrganizationId !== organizationId)
        sessionStorage.setItem('switchedWorkspaceId', organizationId);
      // Store workspace name for toast message after reload
      if (workspaceName) {
        sessionStorage.setItem('switchedWorkspaceName', workspaceName);
      }
      setCookie('organization_id', organizationId);
      dispatch(setOrganizationId(organizationId));
      queryClient.removeQueries();
      window.location.assign('/');
    },
    [currentOrganizationId, dispatch, queryClient],
  );
}
