import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import { ResendDomains } from '../ResendDomains.service';
import { GetMailDomainService } from '../queries/GetMailDomain.service';

@Injectable()
export class DisconnectMailDomainService {
  /** Coordinates removal of tenant and provider domain registrations. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly domains: GetMailDomainService,
    private readonly provider: ResendDomains,
  ) {}

  /** Removes the provider registration while preserving the organization's verified inboxes. */
  async disconnect(id: number): Promise<void> {
    await this.db().transaction(
      /** Preserve the provider ID for retries if Resend is unavailable. */
      async (trx) => {
        const domain = await this.domains.getDomain(id, trx);
        if (domain.resendId) await this.provider.remove(domain.resendId);
        await trx('mail_domains')
          .where({ id })
          .update({ resendId: null, status: 'unconnected', records: null });
      },
    );
  }
}
