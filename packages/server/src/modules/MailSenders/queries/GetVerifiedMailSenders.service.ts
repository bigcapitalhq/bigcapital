import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import type { AddressItem } from '../../MailNotification/MailNotification.types';
import { MailSenderConfig } from '../MailSenderConfig.service';
import { verifiedMailSenders } from './verifiedMailSenders';

@Injectable()
export class GetVerifiedMailSendersService {
  /** Reads available delivery identities from the active tenant. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly config: MailSenderConfig,
  ) {}

  /** Supplies verified choices to customer mail composers without exposing DNS settings. */
  async getVerifiedSenders(): Promise<AddressItem[]> {
    if (!this.config.enabled) return [];
    const senders = await verifiedMailSenders(this.db()).orderBy('s.id');
    return senders.map(
      /** Use the saved display name and normalize the database boolean. */
      (sender) => ({
        mail: sender.email,
        label: sender.name,
        primary: Boolean(sender.isPrimary),
      }),
    );
  }
}
