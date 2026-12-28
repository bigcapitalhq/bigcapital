import { ConflictException, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import type { SalesChannelProvider } from '../ChannelIdentifiers';
import type { SalesChannel } from '../models/SalesChannel';
import { GetChannelStoreService } from './GetChannelStore.service';

@Injectable()
export class GetActiveChannelStoreService {
  /**
   * Uses the same store lookup for locked and unlocked reads.
   */
  constructor(private readonly stores: GetChannelStoreService) {}

  /**
   * Prevents a paused, disconnected or replaced store from accepting pending work.
   */
  async activeStore(
    provider: SalesChannelProvider,
    channelId?: number,
    trx?: Knex.Transaction,
  ): Promise<SalesChannel> {
    const store = await this.stores.store(provider, channelId, trx);
    if (store?.status !== 'connected' || !store.credentials)
      throw new ConflictException('Connect or resume the store first.');
    return store;
  }
}
