import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiFetcher, components } from '@bigcapital/sdk-ts';
import type { ApiResponse } from 'openapi-typescript-fetch';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';

type Settings = components['schemas']['MailSenderSettingsDto'];
export type MailDomain = Settings['domains'][number];
export type MailSender = MailDomain['senders'][number];

export type MailSenderAction =
  | { type: 'add'; name: string; email: string }
  | { type: 'edit'; id: number; name: string }
  | { type: 'verifyEmail'; id: number; code: string }
  | { type: 'resend' | 'primary' | 'remove'; id: number }
  | { type: 'connect' | 'verify' | 'refresh' | 'disconnect'; id: number };

/**
 * Submits one sender or domain change and returns the full updated settings.
 */
function updateSettings(
  api: ApiFetcher,
  action: MailSenderAction,
): Promise<ApiResponse<Settings>> {
  switch (action.type) {
    case 'add':
      return api.path('/api/mail-senders').method('post').create()({
        name: action.name,
        email: action.email,
      });
    case 'edit':
      return api.path('/api/mail-senders/{id}').method('put').create()({
        id: action.id,
        name: action.name,
      });
    case 'verifyEmail':
      return api.path('/api/mail-senders/{id}/verify').method('post').create()({
        id: action.id,
        code: action.code,
      });
    case 'resend':
      return api.path('/api/mail-senders/{id}/resend').method('post').create()({
        id: action.id,
      });
    case 'primary':
      return api.path('/api/mail-senders/{id}/primary').method('post').create()(
        { id: action.id },
      );
    case 'remove':
      return api.path('/api/mail-senders/{id}').method('delete').create()({
        id: action.id,
      });
    case 'connect':
      return api
        .path('/api/mail-senders/domains/{id}/connect')
        .method('post')
        .create()({ id: action.id });
    case 'verify':
      return api
        .path('/api/mail-senders/domains/{id}/verify')
        .method('post')
        .create()({ id: action.id });
    case 'refresh':
      return api
        .path('/api/mail-senders/domains/{id}/refresh')
        .method('post')
        .create()({ id: action.id });
    case 'disconnect':
      return api
        .path('/api/mail-senders/domains/{id}')
        .method('delete')
        .create()({ id: action.id });
  }
}

/**
 * Loads and updates settings in a cache scoped to the active organization.
 */
export function useMailSenders() {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();
  const organizationId = useAuthOrganizationId();
  const queryKey = ['mail-senders', organizationId] as const;

  const settings = useQuery({
    queryKey,
    retry: false,
    /**
     * Loads the organization's own sender addresses and DNS records.
     */
    async queryFn({ signal }): Promise<Settings> {
      const get = api.path('/api/mail-senders').method('get').create();
      const { data } = await get({}, { signal });
      return data;
    },
  });

  const update = useMutation({
    /**
     * Persists a single change through the authenticated SDK.
     */
    async mutationFn(action: MailSenderAction) {
      const { data } = await updateSettings(api, action);
      return data;
    },
    /**
     * Prevents a stale background request from overwriting a successful change.
     */
    async onSuccess(data) {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, data);
    },
  });
  return { settings, update };
}
