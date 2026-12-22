import {
  bulkDeleteManualJournalTemplates,
  createManualJournalTemplate,
  deleteManualJournalTemplate,
  editManualJournalTemplate,
  fetchManualJournalTemplate,
  fetchManualJournalTemplates,
  type ManualJournalTemplateBody,
} from '@bigcapital/sdk-ts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';

function useJournalTemplateQueries() {
  const organizationId = useAuthOrganizationId();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const templatesKey = ['manual-journal-templates', organizationId] as const;
  return { fetcher, templatesKey };
}

export function useManualJournalTemplates(enabled = true) {
  const { fetcher, templatesKey } = useJournalTemplateQueries();
  return useQuery({
    queryKey: templatesKey,
    queryFn: () => fetchManualJournalTemplates(fetcher),
    enabled,
  });
}

export function useManualJournalTemplate(id?: number) {
  const { fetcher, templatesKey } = useJournalTemplateQueries();
  return useQuery({
    queryKey: [...templatesKey, id],
    queryFn: () => fetchManualJournalTemplate(fetcher, id!),
    enabled: id !== undefined,
    retry: false,
  });
}

export function useLoadManualJournalTemplate() {
  const { fetcher, templatesKey } = useJournalTemplateQueries();
  const queryClient = useQueryClient();
  return (id: number) =>
    queryClient.fetchQuery({
      queryKey: [...templatesKey, id],
      queryFn: () => fetchManualJournalTemplate(fetcher, id),
      retry: false,
    });
}

export function useSaveManualJournalTemplate(id?: number) {
  const { fetcher, templatesKey } = useJournalTemplateQueries();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (values: ManualJournalTemplateBody) => {
      if (id === undefined) {
        await createManualJournalTemplate(fetcher, values);
      } else {
        await editManualJournalTemplate(fetcher, id, values);
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey }),
  });
}

export function useDeleteManualJournalTemplate() {
  const { fetcher, templatesKey } = useJournalTemplateQueries();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteManualJournalTemplate(fetcher, id),
    onSuccess: (_result, id) =>
      invalidateDeletedTemplates(queryClient, templatesKey, [id]),
  });
}

export function useBulkDeleteManualJournalTemplates() {
  const { fetcher, templatesKey } = useJournalTemplateQueries();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) =>
      bulkDeleteManualJournalTemplates(fetcher, { ids }),
    onSuccess: (_result, ids) =>
      invalidateDeletedTemplates(queryClient, templatesKey, ids),
  });
}

function invalidateDeletedTemplates(
  queryClient: QueryClient,
  templatesKey: QueryKey,
  ids: readonly number[],
) {
  for (const id of ids) {
    queryClient.removeQueries({ queryKey: [...templatesKey, id], exact: true });
  }
  return queryClient.invalidateQueries({ queryKey: templatesKey });
}
