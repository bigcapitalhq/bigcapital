import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import type { MailDomainRow } from '../MailSenders.types';

@Injectable()
export class GetMailDomainService {
  /** Uses the active tenant for domain lookups outside a transaction. */
  constructor(@Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex) {}

  /** Looks up a tenant domain and locks it when a transaction is supplied. */
  async getDomain(id: number, trx?: Knex.Transaction): Promise<MailDomainRow> {
    const query = (trx ?? this.db())<MailDomainRow>('mail_domains')
      .where({ id })
      .first();
    const domain = await (trx ? query.forUpdate() : query);
    if (!domain) throw new NotFoundException('Domain not found.');
    return domain;
  }
}
