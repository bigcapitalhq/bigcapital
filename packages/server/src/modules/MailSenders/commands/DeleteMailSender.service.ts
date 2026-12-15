import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import type { MailSenderRow } from '../MailSenders.types';
import { ResendDomains } from '../ResendDomains.service';
import { GetMailDomainService } from '../queries/GetMailDomain.service';
import { verifiedMailSenders } from '../queries/verifiedMailSenders';

@Injectable()
export class DeleteMailSenderService {
  /** Coordinates tenant sender removal with provider domain cleanup. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly domains: GetMailDomainService,
    private readonly provider: ResendDomains,
  ) {}

  /** Releases the external domain when deleting its last sender. */
  async remove(id: number): Promise<void> {
    await this.db().transaction(
      /** Lock the domain throughout deletion so a concurrent add cannot lose its domain. */
      async (trx) => {
        const existing = await trx<MailSenderRow>('mail_senders')
          .where({ id })
          .first();
        if (!existing) throw new NotFoundException('Sender not found.');
        const domain = await this.domains.getDomain(existing.domainId, trx);
        const sender = await trx<MailSenderRow>('mail_senders')
          .where({ id })
          .first()
          .forUpdate();
        if (!sender) throw new NotFoundException('Sender not found.');
        await trx('mail_senders').where({ id }).delete();
        const other = await trx('mail_senders')
          .where({ domainId: domain.id })
          .first()
          .forUpdate();
        if (sender.isPrimary) {
          const next =
            (await verifiedMailSenders(trx)
              .orderBy('s.id')
              .first()
              .forUpdate()) ??
            (await trx('mail_senders').orderBy('id').first().forUpdate());
          if (next)
            await trx('mail_senders')
              .where({ id: next.id })
              .update({ isPrimary: true });
        }
        if (!other) {
          await trx('mail_domains').where({ id: domain.id }).delete();
          if (domain.resendId) await this.provider.remove(domain.resendId);
        }
      },
    );
  }
}
