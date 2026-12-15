import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Transaction } from 'objection';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailDomain } from '../models/MailDomain';

@Injectable()
export class GetMailDomainService {
  /** Uses the active tenant for domain lookups outside a transaction. */
  constructor(
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
  ) {}

  /** Looks up a tenant domain and locks it when a transaction is supplied. */
  async getDomain(id: number, trx?: Transaction): Promise<MailDomain> {
    const query = this.mailDomainModel().query(trx).findById(id);
    const domain = await (trx ? query.forUpdate() : query);
    if (!domain) throw new NotFoundException('Domain not found.');
    return domain;
  }
}
