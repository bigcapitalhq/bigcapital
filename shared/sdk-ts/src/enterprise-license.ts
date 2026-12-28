import type { ApiFetcher } from "./fetch-utils";
import type { OpForPath, OpRequestBody, OpResponseBody } from "./utils";

const validatePath = "/api/enterprise-license/validate";
type ValidateLicense = OpForPath<typeof validatePath, "post">;

/**
 * Activates a self-hosted license for all organizations on the server.
 */
export async function validateEnterpriseLicense(
  fetcher: ApiFetcher,
  body: OpRequestBody<ValidateLicense>,
): Promise<OpResponseBody<ValidateLicense>> {
  const post = fetcher.path(validatePath).method("post").create();
  const { data } = await post(body);
  return data;
}

const revokePath = "/api/enterprise-license/revoke";
type RevokeLicense = OpForPath<typeof revokePath, "post">;

/**
 * Removes the matching Enterprise key from the self-hosted installation.
 */
export async function revokeEnterpriseLicense(
  fetcher: ApiFetcher,
  body: OpRequestBody<RevokeLicense>,
): Promise<OpResponseBody<RevokeLicense>> {
  const post = fetcher.path(revokePath).method("post").create();
  const { data } = await post(body);
  return data;
}
