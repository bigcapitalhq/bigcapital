import {
  fetchWorkspaces,
  createWorkspace,
  deleteWorkspace,
  setDefaultWorkspace,
  inactivateWorkspace,
  activateWorkspace,
} from '@bigcapital/sdk-ts';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { workspacesKeys } from './query-keys';
import type {
  Workspace,
  WorkspacesListResponse,
  CreateWorkspaceBody,
  CreateWorkspaceResponse,
  SetDefaultWorkspaceBody,
} from '@bigcapital/sdk-ts';
import { Features } from '@/constants/features';
import { useAuthOrganizationId, useFeatureCan } from '@/hooks/state';
import { useApiFetcher } from '@/hooks/useRequest';

const commonInvalidateQueries = (
  queryClient: ReturnType<typeof useQueryClient>,
) => {
  queryClient.invalidateQueries({ queryKey: workspacesKeys.all() });
};

/**
 * Loads the user’s workspaces only when the active organization has access.
 * @param options.includeInactive - Whether to include inactive workspaces (default: false)
 */
export function useWorkspaces(
  options: { includeInactive?: boolean } & Omit<
    UseQueryOptions<Workspace[]>,
    'queryKey' | 'queryFn'
  > = {},
) {
  const { includeInactive = false, ...props } = options;
  const currentOrganizationId = useAuthOrganizationId();
  const { featureCan } = useFeatureCan();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery<Workspace[]>({
    ...props,
    enabled:
      !!currentOrganizationId &&
      featureCan(Features.Workspaces) &&
      (props.enabled ?? true),
    queryKey: workspacesKeys.list({ includeInactive, currentOrganizationId }),
    queryFn: () =>
      fetchWorkspaces(fetcher, {
        includeInactive: String(includeInactive),
        currentOrganizationId: currentOrganizationId ?? '',
      }),
  });
}

/**
 * Creates a new workspace.
 */
export function useCreateWorkspace(
  props?: UseMutationOptions<
    CreateWorkspaceResponse,
    Error,
    CreateWorkspaceBody
  >,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: (values: CreateWorkspaceBody) =>
      createWorkspace(fetcher, values),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

/**
 * Sets the default workspace for the authenticated user.
 */
export function useSetDefaultWorkspace(
  props?: UseMutationOptions<void, Error, SetDefaultWorkspaceBody>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (values: SetDefaultWorkspaceBody) =>
      setDefaultWorkspace(fetcher, values),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

/**
 * Deletes a workspace (owner only).
 */
export function useDeleteWorkspace(
  props?: UseMutationOptions<void, Error, string>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (organizationId: string) =>
      deleteWorkspace(fetcher, organizationId),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

/**
 * Inactivates a workspace (owner only).
 */
export function useInactivateWorkspace(
  props?: UseMutationOptions<void, Error, string>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (organizationId: string) =>
      inactivateWorkspace(fetcher, organizationId),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

/**
 * Activates (reactivates) a workspace (owner only).
 */
export function useActivateWorkspace(
  props?: UseMutationOptions<void, Error, string>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (organizationId: string) =>
      activateWorkspace(fetcher, organizationId),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export type { WorkspacesListResponse };
