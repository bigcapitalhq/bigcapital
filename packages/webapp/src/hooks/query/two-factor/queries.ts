import {
  confirmTwoFactorSetup,
  confirmWebAuthnRecoveryCodes,
  confirmWebAuthnRegistration,
  deleteWebAuthnCredential,
  disableTwoFactor,
  fetchOrganizationTwoFactor,
  fetchTwoFactorStatus,
  fetchWebAuthnCredentials,
  regenerateTwoFactorRecoveryCodes,
  renameWebAuthnCredential,
  startTwoFactorSetup,
  startWebAuthnDelete,
  startWebAuthnGoogleReauth,
  startWebAuthnRecoveryCodes,
  startWebAuthnRegisterReauth,
  startWebAuthnRegistration,
  updateOrganizationTwoFactor,
} from '@bigcapital/sdk-ts';
import {
  useMutation,
  useQuery,
  useQueryClient,
  UseMutationOptions,
  UseQueryOptions,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import { organizationKeys } from '../organization/query-keys';
import { twoFactorKeys } from './query-keys';
import type {
  OrganizationTwoFactor,
  OrganizationTwoFactorBody,
  TwoFactorConfirmSetupBody,
  TwoFactorRecoveryCodesResponse,
  TwoFactorSetupResponse,
  TwoFactorStatus,
  TwoFactorVerifyBody,
  WebAuthnCredential,
  WebAuthnDeleteBody,
  WebAuthnGoogleReauthStartResponse,
  WebAuthnListResponse,
  WebAuthnOptionsResponse,
  WebAuthnRecoveryCodesConfirmBody,
  WebAuthnRegisterConfirmBody,
  WebAuthnRegisterConfirmResponse,
  WebAuthnRegisterStartBody,
  WebAuthnRenameBody,
} from '@bigcapital/sdk-ts';

/**
 * Two-factor status of the signed-in user (camelCase).
 */
export function useTwoFactorStatus(
  props?: Omit<UseQueryOptions<TwoFactorStatus>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...props,
    queryKey: twoFactorKeys.status(),
    queryFn: () => fetchTwoFactorStatus(fetcher),
  });
}

/**
 * Starts the setup: a new secret and its otpauth URI (camelCase).
 */
export function useStartTwoFactorSetup(
  props?: UseMutationOptions<TwoFactorSetupResponse, Error, void>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: () => startTwoFactorSetup(fetcher),
  });
}

/**
 * Confirms the setup with a code; returns the recovery codes (camelCase).
 */
export function useConfirmTwoFactorSetup(
  props?: UseMutationOptions<
    TwoFactorRecoveryCodesResponse,
    Error,
    TwoFactorConfirmSetupBody
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();

  return useMutation({
    ...props,
    mutationFn: (values: TwoFactorConfirmSetupBody) =>
      confirmTwoFactorSetup(fetcher, values),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: twoFactorKeys.all() });
      props?.onSuccess?.(...args);
    },
  });
}

/**
 * Replaces the recovery codes (password and a code).
 */
export function useRegenerateTwoFactorRecoveryCodes(
  props?: UseMutationOptions<
    TwoFactorRecoveryCodesResponse,
    Error,
    TwoFactorVerifyBody
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();

  return useMutation({
    ...props,
    mutationFn: (values: TwoFactorVerifyBody) =>
      regenerateTwoFactorRecoveryCodes(fetcher, values),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: twoFactorKeys.all() });
      props?.onSuccess?.(...args);
    },
  });
}

/**
 * Turns two-factor off (password and a code).
 */
export function useDisableTwoFactor(
  props?: UseMutationOptions<void, Error, TwoFactorVerifyBody>,
) {
  const fetcher = useApiFetcher();
  const queryClient = useQueryClient();

  return useMutation({
    ...props,
    mutationFn: (values: TwoFactorVerifyBody) =>
      disableTwoFactor(fetcher, values),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: twoFactorKeys.all() });
      props?.onSuccess?.(...args);
    },
  });
}

/**
 * Whether the organization requires two-factor for all users.
 */
export function useOrganizationTwoFactor(
  props?: Omit<UseQueryOptions<OrganizationTwoFactor>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...props,
    queryKey: twoFactorKeys.organization(),
    queryFn: () => fetchOrganizationTwoFactor(fetcher),
  });
}

/**
 * Turns the organization requirement on or off (administrators only).
 */
export function useUpdateOrganizationTwoFactor(
  props?: UseMutationOptions<
    OrganizationTwoFactor,
    Error,
    OrganizationTwoFactorBody
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();

  return useMutation({
    ...props,
    mutationFn: (values: OrganizationTwoFactorBody) =>
      updateOrganizationTwoFactor(fetcher, values),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: twoFactorKeys.organization() });
      queryClient.invalidateQueries({ queryKey: organizationKeys.current() });
      props?.onSuccess?.(...args);
    },
  });
}

/**
 * Lists registered security keys and passkeys for the signed-in user.
 */
export function useWebAuthnCredentials(
  props?: Omit<UseQueryOptions<WebAuthnListResponse>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...props,
    queryKey: twoFactorKeys.webauthn(),
    queryFn: () => fetchWebAuthnCredentials(fetcher),
  });
}

/**
 * Starts fresh Google reauthentication for passwordless first passkey setup.
 */
export function useStartWebAuthnGoogleReauth(
  props?: UseMutationOptions<WebAuthnGoogleReauthStartResponse, Error, void>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: () => startWebAuthnGoogleReauth(fetcher),
  });
}

/**
 * Starts WebAuthn reauthentication with an existing key before adding another.
 */
export function useStartWebAuthnRegisterReauth(
  props?: UseMutationOptions<WebAuthnOptionsResponse, Error, void>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: () => startWebAuthnRegisterReauth(fetcher),
  });
}

/**
 * Starts WebAuthn registration for the signed-in user (after step-up reauth).
 */
export function useStartWebAuthnRegistration(
  props?: UseMutationOptions<
    WebAuthnOptionsResponse,
    Error,
    WebAuthnRegisterStartBody
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: (body: WebAuthnRegisterStartBody) =>
      startWebAuthnRegistration(fetcher, body),
  });
}

/**
 * Confirms WebAuthn registration and invalidates security queries.
 */
export function useConfirmWebAuthnRegistration(
  props?: UseMutationOptions<
    WebAuthnRegisterConfirmResponse,
    Error,
    WebAuthnRegisterConfirmBody
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();

  return useMutation({
    ...props,
    mutationFn: (values: WebAuthnRegisterConfirmBody) =>
      confirmWebAuthnRegistration(fetcher, values),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: twoFactorKeys.all() });
      props?.onSuccess?.(...args);
    },
  });
}

/**
 * Renames one registered security key or passkey.
 */
export function useRenameWebAuthnCredential(
  props?: UseMutationOptions<
    WebAuthnCredential,
    Error,
    { id: number } & WebAuthnRenameBody
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();

  return useMutation({
    ...props,
    mutationFn: ({ id, name }) =>
      renameWebAuthnCredential(fetcher, id, { name }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: twoFactorKeys.webauthn() });
      props?.onSuccess?.(...args);
    },
  });
}

/**
 * Starts WebAuthn reauthentication for removing a credential (passwordless accounts).
 */
export function useStartWebAuthnDelete(
  props?: UseMutationOptions<WebAuthnOptionsResponse, Error, { id: number }>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: ({ id }) => startWebAuthnDelete(fetcher, id),
  });
}

/**
 * Removes one registered security key or passkey (password or WebAuthn reauth).
 */
export function useDeleteWebAuthnCredential(
  props?: UseMutationOptions<void, Error, { id: number } & WebAuthnDeleteBody>,
) {
  const fetcher = useApiFetcher();
  const queryClient = useQueryClient();

  return useMutation({
    ...props,
    mutationFn: ({ id, ...body }) =>
      deleteWebAuthnCredential(fetcher, id, body),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: twoFactorKeys.all() });
      props?.onSuccess?.(...args);
    },
  });
}

/**
 * Starts WebAuthn-verified recovery-code rotation.
 */
export function useStartWebAuthnRecoveryCodes(
  props?: UseMutationOptions<WebAuthnOptionsResponse, Error, void>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: () => startWebAuthnRecoveryCodes(fetcher),
  });
}

/**
 * Confirms WebAuthn-verified recovery-code rotation and returns new codes.
 */
export function useConfirmWebAuthnRecoveryCodes(
  props?: UseMutationOptions<
    TwoFactorRecoveryCodesResponse,
    Error,
    WebAuthnRecoveryCodesConfirmBody
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();

  return useMutation({
    ...props,
    mutationFn: (values: WebAuthnRecoveryCodesConfirmBody) =>
      confirmWebAuthnRecoveryCodes(fetcher, values),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: twoFactorKeys.all() });
      props?.onSuccess?.(...args);
    },
  });
}
