import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { SalesChannel } from '../models/SalesChannel';

@Injectable()
export class UpdateChannelVersionService {
  /**
   * Uses the current tenant connection when the caller has no transaction.
   */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,
  ) {}

  /**
   * Applies a configuration change once, invalidating all pending approvals.
   */
  async updateVersion(
    { id, provider, version }: SalesChannel,
    changes: Partial<SalesChannel>,
    trx?: Knex.Transaction,
  ) {
    const count = await this.salesChannelModel()
      .query(trx)
      .where({ id, provider, version })
      .patch({ ...changes, version: version + 1 });
    if (!count)
      throw new ConflictException(
        'Store settings changed. Refresh the channel and try again.',
      );
  }
}
