import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import { MailSenderConfig } from '../MailSenderConfig.service';
import type { MailDomainDto, MailSenderSettingsDto } from '../MailSenders.dto';
import type { MailDomainRow, MailSenderRow } from '../MailSenders.types';

@Injectable()
export class GetMailSenderSettingsService {
  /** Combines tenant sender records with platform delivery settings. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly config: MailSenderConfig,
  ) {}

  /** Returns only display fields and public DNS records from the current tenant. */
  async getSettings(): Promise<MailSenderSettingsDto> {
    const settings: MailSenderSettingsDto = {
      enabled: this.config.enabled,
      fallbackEmail: this.config.fallbackEmail,
      domains: [],
    };
    if (!settings.enabled) return settings;

    const [domains, senders] = await Promise.all([
      this.db()<MailDomainRow>('mail_domains').orderBy('id'),
      this.db()<MailSenderRow>('mail_senders')
        .select('id', 'domainId', 'name', 'email', 'verified', 'isPrimary')
        .orderBy('id'),
    ]);
    const byId = new Map<number, MailDomainDto>();
    for (const { id, name, status, records } of domains) {
      byId.set(id, {
        id,
        name,
        status,
        records:
          typeof records === 'string' ? JSON.parse(records) : (records ?? []),
        senders: [],
      });
    }
    for (const { id, name, email, verified, isPrimary, domainId } of senders) {
      byId.get(domainId)?.senders.push({
        id,
        name,
        email,
        verified: Boolean(verified),
        primary: Boolean(isPrimary),
      });
    }
    settings.domains = Array.from(byId.values());
    return settings;
  }
}
