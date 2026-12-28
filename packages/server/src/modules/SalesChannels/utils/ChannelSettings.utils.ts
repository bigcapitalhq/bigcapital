import { ConflictException } from '@nestjs/common';
import type { SalesChannelProvider } from '../ChannelIdentifiers';
import type { SalesChannel } from '../models/SalesChannel';
import type { ChannelMappingsDto } from '../SalesChannel.dto';

/** Verifies the owner of a loaded store before any provider-specific work. */
export function assertChannelProvider(
  store: SalesChannel,
  provider: SalesChannelProvider,
) {
  if (store.provider !== provider)
    throw new ConflictException('The store belongs to another sales channel.');
}

/**
 * Disallows stale settings writes from other tabs or in-flight requests.
 */
export function checkVersion(
  store: SalesChannel | undefined,
  expected: number,
) {
  if ((store?.version ?? 0) !== expected)
    throw new ConflictException(
      'Store settings changed. Refresh the channel and try again.',
    );
}

/**
 * Returns a typed mapping version without exposing the stored credential envelope.
 */
export function savedMappings(
  store?: SalesChannel,
): ChannelMappingsDto | undefined {
  if (store?.mappings)
    return { ...JSON.parse(store.mappings), version: store.version };
}
