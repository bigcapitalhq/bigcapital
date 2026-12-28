import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { SalesChannelProvider } from '@/modules/SalesChannels/ChannelIdentifiers';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { ChannelVersionDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { storeUrlHash } from '@/modules/SalesChannels/storeUrlHash';
import { checkVersion } from '@/modules/SalesChannels/utils/ChannelSettings.utils';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

/** The connector supplies a canonical address before authorization and again before saving. */
export interface ChannelConnectionSettings extends ChannelVersionDto {
  name: string;
  storeUrl: string;
}

/** Identifies the permanent store record to rotate, or a new connection for this provider. */
export interface ValidatedChannelConnection {
  readonly provider: SalesChannelProvider;
  readonly storeUrl: string;
  readonly name: string;
  readonly current?: SalesChannel;
}

/** Report a duplicate consistently during preflight and after a concurrent insert. */
export function duplicateChannelStore() {
  return new ConflictException(
    'This store already exists. Reconnect the existing store.',
  );
}

@Injectable()
export class ChannelConnectionValidator {
  /** Scope every store lookup to the current tenant and the installed provider. */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,
    private readonly channels: SalesChannelsApplication,
  ) {}

  /**
   * Locks reconnections to the original store and the latest channel settings.
   */
  async validate(
    provider: SalesChannelProvider,
    { storeUrl, name: label, channelId, version }: ChannelConnectionSettings,
  ): Promise<ValidatedChannelConnection> {
    const name = label.trim();
    if (!name) throw new BadRequestException('Enter a store name.');
    if (version === 0 && channelId === undefined) {
      const duplicate = await this.salesChannelModel()
        .query()
        .select('id')
        .findOne({ provider, storeUrlHash: storeUrlHash(storeUrl) });
      if (duplicate) throw duplicateChannelStore();
      return { provider, storeUrl, name };
    }
    const current = await this.channels.store(provider, channelId);
    checkVersion(current, version);
    if (current && current.storeUrl !== storeUrl)
      throw new ConflictException(
        'Reconnect the original store to preserve its order history.',
      );
    return { provider, storeUrl, name, current };
  }
}
