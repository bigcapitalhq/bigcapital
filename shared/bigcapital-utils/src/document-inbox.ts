/** Allow single separators between words while keeping the address easy to type. */
export const inboxPrefixPattern = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i;

/** Reserve space for the hyphen, 32 random hex digits and the configured domain. */
export function inboxPrefixLimit(domain: string): number {
  return Math.min(64, 254 - 1 - domain.length) - 33;
}

/** Split at the final hyphen so a custom prefix may itself contain hyphens. */
export function parseInboxAlias(alias: string) {
  const separator = alias.lastIndexOf('-');
  const prefix = alias.slice(0, separator);
  const suffix = alias.slice(separator + 1);
  if (
    separator < 1 ||
    alias.length > 64 ||
    !inboxPrefixPattern.test(prefix) ||
    !/^[a-f0-9]{32}$/.test(suffix)
  ) {
    return undefined;
  }
  return { prefix, suffix };
}
