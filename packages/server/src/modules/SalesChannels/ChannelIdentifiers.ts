declare const providerId: unique symbol;

/** A stable, connector-defined identifier persisted on a sales channel. */
export type SalesChannelProvider = string & { readonly [providerId]: true };

/** Validate provider names at registration time against the tenant column's length and case. */
export function channelProviderId<Id extends string>(
  id: Id,
): Id & SalesChannelProvider {
  if (!/^[a-z][a-z0-9_-]{0,31}$/.test(id))
    throw new Error('Invalid sales channel provider ID.');
  return id as Id & SalesChannelProvider;
}

/** Keep provider IDs opaque and bounded, including IDs too large for JavaScript numbers. */
export const channelExternalId = externalIdPattern(64);
export const channelGatewayId = externalIdPattern(100);

/** Exclude whitespace, controls and characters that cannot round-trip through three-byte tenant UTF-8. */
function externalIdPattern(limit: number): RegExp {
  return new RegExp(
    String.raw`^[^\s\p{Cc}\p{Cs}\u{10000}-\u{10ffff}]{1,${limit}}$`,
    'u',
  );
}

/** Check provider evidence and API input without coercing or rewriting an identifier. */
export function validChannelExternalId(
  id: string,
  providerPattern: RegExp,
): boolean {
  return (
    typeof id === 'string' &&
    channelExternalId.test(id) &&
    providerPattern.test(id)
  );
}
