import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailSenderConfig } from '../MailSenderConfig.service';
import type { MailSenderSettingsDto } from '../MailSenders.dto';
import { MailDomain } from '../models/MailDomain';

@Injectable()
export class GetMailSenderSettingsService {
  /**
   * Combines tenant sender records with platform delivery settings.
   */
  constructor(
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
    private readonly config: MailSenderConfig,
  ) {}

  /**
   * Returns only display fields and public DNS records from the current tenant.
   */
  async getSettings(): Promise<MailSenderSettingsDto> {
    const settings: MailSenderSettingsDto = {
      enabled: this.config.enabled,
      fallbackEmail: this.config.fallbackEmail,
      domains: [],
    };
    if (!settings.enabled) return settings;

    const domains = await this.mailDomainModel().query().modify('forSettings');
    settings.domains = domains.map(
      /**
       * Expose the DNS instructions without provider identifiers.
       */
      ({ id, name, status, records, senders }) => ({
        id,
        name,
        status,
        records: records ?? [],
        senders: senders.map(
          /**
           * Normalize database flags and omit private mailbox challenges.
           */
          (sender) => ({
            id: sender.id,
            name: sender.name,
            email: sender.email,
            verified: Boolean(sender.verified),
            primary: Boolean(sender.isPrimary),
          }),
        ),
      }),
    );
    return settings;
  }
}
