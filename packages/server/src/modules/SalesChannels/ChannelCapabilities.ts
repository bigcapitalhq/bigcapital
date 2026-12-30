import { BadRequestException } from '@nestjs/common';
import type { SalesChannelDto } from './SalesChannel.dto';

/** Describes provider support independently of store preferences and user permissions. */
export interface ChannelCapabilities {
  readonly webhooks: boolean;
  readonly refunds: boolean;
  readonly automaticPosting: boolean;
  readonly productTracking: boolean;
  readonly customerTracking: boolean;
  readonly stockSync: boolean;
}

type ChannelOptIns = Partial<
  Pick<
    SalesChannelDto,
    | 'autoPostEnabled'
    | 'productTrackingEnabled'
    | 'customerTrackingEnabled'
    | 'stockSyncEnabled'
  >
>;

/** Rejects unsupported opt-ins while allowing older clients to omit or disable settings. */
export function assertChannelPreferences(
  capabilities: ChannelCapabilities,
  preferences: ChannelOptIns,
) {
  if (preferences.autoPostEnabled && !capabilities.automaticPosting)
    throw new BadRequestException(
      'This channel does not support automatic posting.',
    );
  if (preferences.productTrackingEnabled && !capabilities.productTracking)
    throw new BadRequestException(
      'This channel does not support product tracking.',
    );
  if (preferences.customerTrackingEnabled && !capabilities.customerTracking)
    throw new BadRequestException(
      'This channel does not support customer tracking.',
    );
  if (preferences.stockSyncEnabled && !capabilities.stockSync)
    throw new BadRequestException('This channel does not support stock sync.');
}
