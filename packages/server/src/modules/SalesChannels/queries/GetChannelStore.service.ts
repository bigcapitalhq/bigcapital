import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { SalesChannelProvider } from '../ChannelIdentifiers';
import { SalesChannel } from '../models/SalesChannel';

@Injectable()
export class GetChannelStoreService {
  /**
   * Resolves store connections for the active tenant.
   */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,
  ) {}

  /**
   * Resolves the store in a consistent lock order and rejects ambiguous legacy calls.
   */
  async store(
    provider: SalesChannelProvider,
    channelId?: number,
    trx?: Knex.Transaction,
  ): Promise<SalesChannel | undefined> {
    const query = this.salesChannelModel().query(trx).where({ provider });
    if (trx) query.forUpdate();

    if (channelId !== undefined) {
      const store = await query.findById(channelId);
      if (!store) {
        throw new NotFoundException('Store connection not found.');
      }
      return store;
    }
    const [store, other] = await query.limit(2);
    if (other) {
      throw new ConflictException('Select a store connection first.');
    }
    return store;
  }
}
