import type { ApiFetcher } from "./fetch-utils";
import { paths } from "./schema";
import { OpForPath, OpRequestBody, OpResponseBody } from "./utils";
import { transformKeysToCamelCase } from "./utils/case-transform";

// Two-factor authentication (TOTP) of the signed-in user and the organization
// setting that requires it. The sign-in steps live in ./authentication.
export const TWO_FACTOR_ROUTES = {
  STATUS: "/api/auth/two-factor",
  SETUP: "/api/auth/two-factor/setup",
  SETUP_CONFIRM: "/api/auth/two-factor/setup/confirm",
  RECOVERY_CODES: "/api/auth/two-factor/recovery-codes",
  DISABLE: "/api/auth/two-factor/disable",
  WEBAUTHN_LIST: "/api/auth/two-factor/webauthn",
  WEBAUTHN_GOOGLE_REAUTH_START:
    "/api/auth/two-factor/webauthn/reauth/google/start",
  WEBAUTHN_REGISTER_REAUTH_START:
    "/api/auth/two-factor/webauthn/register/reauth/start",
  WEBAUTHN_REGISTER_START: "/api/auth/two-factor/webauthn/register/start",
  WEBAUTHN_REGISTER_CONFIRM: "/api/auth/two-factor/webauthn/register/confirm",
  WEBAUTHN_RENAME: "/api/auth/two-factor/webauthn/{id}",
  WEBAUTHN_DELETE_START: "/api/auth/two-factor/webauthn/{id}/delete/start",
  WEBAUTHN_DELETE: "/api/auth/two-factor/webauthn/{id}/delete",
  WEBAUTHN_RECOVERY_CODES_START:
    "/api/auth/two-factor/webauthn/recovery-codes/start",
  WEBAUTHN_RECOVERY_CODES_CONFIRM:
    "/api/auth/two-factor/webauthn/recovery-codes/confirm",
  ORGANIZATION: "/api/organization/two-factor",
} as const satisfies Record<string, keyof paths>;

export type TwoFactorStatus = OpResponseBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.STATUS, "get">
>;
export type TwoFactorSetupResponse = OpResponseBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.SETUP, "post">
>;
export type TwoFactorConfirmSetupBody = OpRequestBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.SETUP_CONFIRM, "post">
>;
export type TwoFactorRecoveryCodesResponse = OpResponseBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.SETUP_CONFIRM, "post">
>;
export type TwoFactorVerifyBody = OpRequestBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.DISABLE, "post">
>;
export type OrganizationTwoFactor = OpResponseBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.ORGANIZATION, "get">
>;
export type OrganizationTwoFactorBody = OpRequestBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.ORGANIZATION, "put">
>;
export type WebAuthnListResponse = OpResponseBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_LIST, "get">
>;
export type WebAuthnGoogleReauthStartResponse = OpResponseBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_GOOGLE_REAUTH_START, "post">
>;
export type WebAuthnCredential = WebAuthnListResponse["credentials"][number];
export type WebAuthnOptionsResponse = OpResponseBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_REGISTER_START, "post">
>;
export type WebAuthnRegisterStartBody = OpRequestBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_REGISTER_START, "post">
>;
export type WebAuthnRegisterConfirmBody = OpRequestBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_REGISTER_CONFIRM, "post">
>;
export type WebAuthnRegisterConfirmResponse = OpResponseBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_REGISTER_CONFIRM, "post">
>;
export type WebAuthnRenameBody = OpRequestBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_RENAME, "patch">
>;
export type WebAuthnDeleteBody = OpRequestBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_DELETE, "post">
>;
export type WebAuthnRecoveryCodesConfirmBody = OpRequestBody<
  OpForPath<typeof TWO_FACTOR_ROUTES.WEBAUTHN_RECOVERY_CODES_CONFIRM, "post">
>;

export async function fetchTwoFactorStatus(
  fetcher: ApiFetcher,
): Promise<TwoFactorStatus> {
  const get = fetcher.path(TWO_FACTOR_ROUTES.STATUS).method("get").create();
  const { data } = await get({});
  return data as TwoFactorStatus;
}

export async function startTwoFactorSetup(
  fetcher: ApiFetcher,
): Promise<TwoFactorSetupResponse> {
  const post = fetcher.path(TWO_FACTOR_ROUTES.SETUP).method("post").create();
  const { data } = await post({} as never);
  return data as TwoFactorSetupResponse;
}

export async function confirmTwoFactorSetup(
  fetcher: ApiFetcher,
  body: TwoFactorConfirmSetupBody,
): Promise<TwoFactorRecoveryCodesResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.SETUP_CONFIRM)
    .method("post")
    .create();
  const { data } = await post(body as never);
  return data as TwoFactorRecoveryCodesResponse;
}

export async function regenerateTwoFactorRecoveryCodes(
  fetcher: ApiFetcher,
  body: TwoFactorVerifyBody,
): Promise<TwoFactorRecoveryCodesResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.RECOVERY_CODES)
    .method("post")
    .create();
  const { data } = await post(body as never);
  return data as TwoFactorRecoveryCodesResponse;
}

export async function disableTwoFactor(
  fetcher: ApiFetcher,
  body: TwoFactorVerifyBody,
): Promise<void> {
  const post = fetcher.path(TWO_FACTOR_ROUTES.DISABLE).method("post").create();
  await post(body as never);
}

export async function fetchOrganizationTwoFactor(
  fetcher: ApiFetcher,
): Promise<OrganizationTwoFactor> {
  const get = fetcher
    .path(TWO_FACTOR_ROUTES.ORGANIZATION)
    .method("get")
    .create();
  const { data } = await get({});
  return data as OrganizationTwoFactor;
}

export async function updateOrganizationTwoFactor(
  fetcher: ApiFetcher,
  body: OrganizationTwoFactorBody,
): Promise<OrganizationTwoFactor> {
  const put = fetcher
    .path(TWO_FACTOR_ROUTES.ORGANIZATION)
    .method("put")
    .create();
  const { data } = await put(body as never);
  return data as OrganizationTwoFactor;
}

export async function fetchWebAuthnCredentials(
  fetcher: ApiFetcher,
): Promise<WebAuthnListResponse> {
  const get = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_LIST)
    .method("get")
    .create();
  const { data } = await get({});
  return transformKeysToCamelCase<WebAuthnListResponse>(data);
}

export async function startWebAuthnGoogleReauth(
  fetcher: ApiFetcher,
): Promise<WebAuthnGoogleReauthStartResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_GOOGLE_REAUTH_START)
    .method("post")
    .create();
  const { data } = await post({} as never);
  return transformKeysToCamelCase<WebAuthnGoogleReauthStartResponse>(data);
}

export async function startWebAuthnRegisterReauth(
  fetcher: ApiFetcher,
): Promise<WebAuthnOptionsResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_REGISTER_REAUTH_START)
    .method("post")
    .create();
  const { data } = await post({} as never);
  return transformKeysToCamelCase<WebAuthnOptionsResponse>(data);
}

export async function startWebAuthnRegistration(
  fetcher: ApiFetcher,
  body: WebAuthnRegisterStartBody = {},
): Promise<WebAuthnOptionsResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_REGISTER_START)
    .method("post")
    .create();
  const { data } = await post(body as never);
  return transformKeysToCamelCase<WebAuthnOptionsResponse>(data);
}

export async function confirmWebAuthnRegistration(
  fetcher: ApiFetcher,
  body: WebAuthnRegisterConfirmBody,
): Promise<WebAuthnRegisterConfirmResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_REGISTER_CONFIRM)
    .method("post")
    .create();
  const { data } = await post(body as never);
  return transformKeysToCamelCase<WebAuthnRegisterConfirmResponse>(data);
}

export async function renameWebAuthnCredential(
  fetcher: ApiFetcher,
  id: number,
  body: WebAuthnRenameBody,
): Promise<WebAuthnCredential> {
  const patch = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_RENAME)
    .method("patch")
    .create();
  const { data } = await patch({ id, ...body } as never);
  return transformKeysToCamelCase<WebAuthnCredential>(data);
}

export async function startWebAuthnDelete(
  fetcher: ApiFetcher,
  id: number,
): Promise<WebAuthnOptionsResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_DELETE_START)
    .method("post")
    .create();
  const { data } = await post({ id } as never);
  return transformKeysToCamelCase<WebAuthnOptionsResponse>(data);
}

export async function deleteWebAuthnCredential(
  fetcher: ApiFetcher,
  id: number,
  body: WebAuthnDeleteBody,
): Promise<void> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_DELETE)
    .method("post")
    .create();
  await post({ id, ...body } as never);
}

export async function startWebAuthnRecoveryCodes(
  fetcher: ApiFetcher,
): Promise<WebAuthnOptionsResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_RECOVERY_CODES_START)
    .method("post")
    .create();
  const { data } = await post({} as never);
  return transformKeysToCamelCase<WebAuthnOptionsResponse>(data);
}

export async function confirmWebAuthnRecoveryCodes(
  fetcher: ApiFetcher,
  body: WebAuthnRecoveryCodesConfirmBody,
): Promise<TwoFactorRecoveryCodesResponse> {
  const post = fetcher
    .path(TWO_FACTOR_ROUTES.WEBAUTHN_RECOVERY_CODES_CONFIRM)
    .method("post")
    .create();
  const { data } = await post(body as never);
  return transformKeysToCamelCase<TwoFactorRecoveryCodesResponse>(data);
}
