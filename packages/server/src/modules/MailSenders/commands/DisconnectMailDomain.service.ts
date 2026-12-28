import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailDomain } from '../models/MailDomain';
import { ResendDomains } from '../ResendDomains.service';

@Injectable()
export class DisconnectMailDomainService {
  /**
   * Coordinates removal of tenant and provider domain registrations.
   */
  constructor(
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
    private readonly provider: ResendDomains,
  ) {}

  /**
   * Removes the provider registration while preserving the organization's verified inboxes.
   */
  async disconnect(id: number): Promise<void> {
    const mailDomainModel = this.mailDomainModel();
    await mailDomainModel.transaction(
      /**
       * Preserve the provider ID for retries if Resend is unavailable.
       */
      async (trx) => {
        const domain = await mailDomainModel
          .query(trx)
          .findById(id)
          .forUpdate();

        if (!domain) {
          throw new NotFoundException('Domain not found.');
        }
        if (domain.resendId) await this.provider.remove(domain.resendId);
        await domain
          .$query(trx)
          .patch({ resendId: null, status: 'unconnected', records: null });
      },
    );
  }
}
