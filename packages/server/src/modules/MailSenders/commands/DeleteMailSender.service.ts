import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailDomain } from '../models/MailDomain';
import { MailSender } from '../models/MailSender';
import { ResendDomains } from '../ResendDomains.service';

@Injectable()
export class DeleteMailSenderService {
  /**
   * Coordinates tenant sender removal with provider domain cleanup.
   */
  constructor(
    @Inject(MailSender.name)
    private readonly mailSenderModel: TenantModelProxy<typeof MailSender>,
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
    private readonly provider: ResendDomains,
  ) {}

  /**
   * Releases the external domain when deleting its last sender.
   */
  async remove(id: number): Promise<void> {
    const senders = this.mailSenderModel();
    await senders.transaction(
      /**
       * Lock the domain throughout deletion so a concurrent add cannot lose its domain.
       */
      async (trx) => {
        const existing = await senders
          .query(trx)
          .select('domainId')
          .findById(id);

        if (!existing) {
          throw new NotFoundException('Sender not found.');
        }

        const domain = await this.mailDomainModel()
          .query(trx)
          .findById(existing.domainId)
          .forUpdate();

        if (!domain) {
          throw new NotFoundException('Domain not found.');
        }

        const sender = await senders.query(trx).findById(id).forUpdate();
        if (!sender) throw new NotFoundException('Sender not found.');

        await sender.$query(trx).delete();

        const other = await domain
          .$relatedQuery('senders', trx)
          .select('id')
          .first()
          .forUpdate();

        if (sender.isPrimary) {
          const next =
            (await senders
              .query(trx)
              .modify('deliverable')
              .modify('inCreationOrder')
              .first()
              .forUpdate()) ??
            (await senders
              .query(trx)
              .modify('inCreationOrder')
              .first()
              .forUpdate());

          if (next) await next.$query(trx).patch({ isPrimary: true });
        }
        if (!other) {
          await domain.$query(trx).delete();
          if (domain.resendId) await this.provider.remove(domain.resendId);
        }
      },
    );
  }
}
