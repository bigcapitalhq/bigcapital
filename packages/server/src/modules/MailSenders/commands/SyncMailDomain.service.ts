import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import type { MailDomainRow } from '../MailSenders.types';
import { ResendDomains } from '../ResendDomains.service';

@Injectable()
export class SyncMailDomainService {
  /** Uses the tenant database to persist provider verification results. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly provider: ResendDomains,
  ) {}

  /** Updates DNS status only if the same provider registration is still connected. */
  async sync(
    domain: Pick<MailDomainRow, 'id' | 'name' | 'resendId'>,
    verify = false,
  ): Promise<boolean> {
    const result = await this.provider.get(
      domain.resendId,
      domain.name,
      verify,
    );
    await this.db()<MailDomainRow>('mail_domains')
      .where({ id: domain.id, resendId: domain.resendId })
      .update(
        result
          ? { status: result.status, records: JSON.stringify(result.records) }
          : { status: 'missing', records: null, resendId: null },
      );
    return result?.status === 'verified';
  }
}
