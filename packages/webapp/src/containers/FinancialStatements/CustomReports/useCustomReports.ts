import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import type { NewReport, SavedReport } from './configuration';
import type { components } from '@bigcapital/sdk-ts';
import {
  useAuthOrganizationId,
  useAuthUserId,
} from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';

type Change =
  | { create: NewReport }
  | { id: number; update: components['schemas']['UpdateCustomReportDto'] }
  | { remove: number };

/** Partition saved configurations by tenant and signed-in user. */
function useReportKey() {
  return ['custom-reports', useAuthOrganizationId(), useAuthUserId()] as const;
}

/** Load the accessible directory or just the active custom report. */
export function useCustomReports(id?: number) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    queryKey: [...useReportKey(), id],
    enabled: id === undefined || id > 0,
    retry: false,
    /** Keep standard report pages independent of the saved reports API. */
    queryFn: async (): Promise<SavedReport[]> => {
      if (id) {
        const get = fetcher
          .path('/api/custom-reports/{id}')
          .method('get')
          .create();
        return [(await get({ id })).data];
      }
      const list = fetcher.path('/api/custom-reports').method('get').create();
      return (await list({})).data;
    },
  });
}

/** Refresh the directory and active report after successful writes. */
export function useChangeReport() {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const client = useQueryClient();
  const queryKey = useReportKey();
  return useMutation({
    /** Send only the fields appropriate to the selected action. */
    mutationFn: async (change: Change): Promise<SavedReport | undefined> => {
      if ('create' in change) {
        const create = fetcher
          .path('/api/custom-reports')
          .method('post')
          .create();
        return (await create(change.create)).data;
      }
      if ('update' in change) {
        const update = fetcher
          .path('/api/custom-reports/{id}')
          .method('patch')
          .create();
        return (await update({ id: change.id, ...change.update })).data;
      }
      const remove = fetcher
        .path('/api/custom-reports/{id}')
        .method('delete')
        .create();
      await remove({ id: change.remove });
    },
    /** Cache the returned settings before reopening the saved report. */
    onSuccess: (report) => {
      if (report) client.setQueryData([...queryKey, report.id], [report]);
      return client.invalidateQueries({ queryKey });
    },
  });
}
