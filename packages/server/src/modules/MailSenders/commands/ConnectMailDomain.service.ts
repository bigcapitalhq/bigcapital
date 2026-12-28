import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailDomain } from '../models/MailDomain';
import { ResendDomains } from '../ResendDomains.service';

@Injectable()
export class ConnectMailDomainService {
  /**
   * Connects the tenant domain registry to Resend.
   */
  constructor(
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
    private readonly provider: ResendDomains,
  ) {}

  /**
   * Registers only domains for which this organization has proved mailbox access.
   */
  async connect(id: number): Promise<void> {
    const mailDomainModel = this.mailDomainModel();
    await mailDomainModel.transaction(
      /**
       * Serialize connect and disconnect calls for one local domain.
       */
      async (trx) => {
        const domain = await mailDomainModel
          .query(trx)
          .findById(id)
          .forUpdate();

        if (!domain) {
          throw new NotFoundException('Domain not found.');
        }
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
