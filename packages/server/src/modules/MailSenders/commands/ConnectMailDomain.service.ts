import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailDomain } from '../models/MailDomain';
import { ResendDomains } from '../ResendDomains.service';
import { GetMailDomainService } from '../queries/GetMailDomain.service';

@Injectable()
export class ConnectMailDomainService {
  /** Connects the tenant domain registry to Resend. */
  constructor(
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
    private readonly domains: GetMailDomainService,
    private readonly provider: ResendDomains,
  ) {}

  /** Registers only domains for which this organization has proved mailbox access. */
  async connect(id: number): Promise<void> {
    await this.mailDomainModel().transaction(
      /** Serialize connect and disconnect calls for one local domain. */
      async (trx) => {
        const domain = await this.domains.getDomain(id, trx);
        if (domain.resendId) return;
        const verified = await domain
          .$relatedQuery('senders', trx)
          .modify('mailboxVerified')
          .select('id')
          .first();
        if (!verified)
          throw new BadRequestException(
            'Verify a sender address on this domain first.',
          );
        const created = await this.provider.create(domain.name);
        await domain.$query(trx).patch({
          resendId: created.id,
          status: created.status,
          records: created.records,
        });
      },
    );
  }
}
