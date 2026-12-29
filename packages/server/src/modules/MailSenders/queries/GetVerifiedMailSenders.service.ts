import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { AddressItem } from '../../MailNotification/MailNotification.types';
import { MailSenderConfig } from '../MailSenderConfig.service';
import { MailSender } from '../models/MailSender';

@Injectable()
export class GetVerifiedMailSendersService {
  /**
   * Reads available delivery identities from the active tenant.
   */
  constructor(
    @Inject(MailSender.name)
    private readonly mailSenderModel: TenantModelProxy<typeof MailSender>,
    private readonly config: MailSenderConfig,
  ) {}

  /**
   * Supplies verified choices to customer mail composers without exposing DNS settings.
   */
  async getVerifiedSenders(): Promise<AddressItem[]> {
    if (!this.config.enabled) return [];
    const senders = await this.mailSenderModel()
      .query()
      .modify('deliverable')
      .modify('inCreationOrder');
    return senders.map(
      /**
       * Use the saved display name and normalize the database boolean.
       */
      (sender) => ({
        mail: sender.email,
        label: sender.name,
        primary: Boolean(sender.isPrimary),
      }),
    );
  }
}
