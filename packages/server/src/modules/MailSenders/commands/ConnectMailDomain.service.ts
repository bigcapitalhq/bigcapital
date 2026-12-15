import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import { ResendDomains } from '../ResendDomains.service';
import { GetMailDomainService } from '../queries/GetMailDomain.service';

@Injectable()
export class ConnectMailDomainService {
  /** Connects the tenant domain registry to Resend. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly domains: GetMailDomainService,
    private readonly provider: ResendDomains,
  ) {}

  /** Registers only domains for which this organization has proved mailbox access. */
  async connect(id: number): Promise<void> {
    await this.db().transaction(
      /** Serialize connect and disconnect calls for one local domain. */
      async (trx) => {
        const domain = await this.domains.getDomain(id, trx);
        if (domain.resendId) return;
        const verified = await trx('mail_senders')
          .where({ domainId: id, verified: true })
          .first();
        if (!verified)
          throw new BadRequestException(
            'Verify a sender address on this domain first.',
          );
        const created = await this.provider.create(domain.name);
        await trx('mail_domains')
          .where({ id })
          .update({
            resendId: created.id,
            status: created.status,
            records: JSON.stringify(created.records),
          });
      },
    );
  }
}
