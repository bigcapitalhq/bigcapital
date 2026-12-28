import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailSender } from '../models/MailSender';

@Injectable()
export class SetPrimaryMailSenderService {
  /**
   * Uses the active tenant connection for primary sender changes.
   */
  constructor(
    @Inject(MailSender.name)
    private readonly mailSenderModel: TenantModelProxy<typeof MailSender>,
  ) {}

  /**
   * Switches the organization's primary address in one transaction.
   */
  async setPrimary(id: number): Promise<void> {
    const senders = this.mailSenderModel();
    await senders.transaction(
      /**
       * Serialize primary changes and reject unverified choices.
       */
      async (trx) => {
        await senders.query(trx).modify('primary').patch({ isPrimary: null });
        const sender = await senders
          .query(trx)
          .modify('deliverable')
          .findById(id)
          .forUpdate();
        if (!sender)
          throw new BadRequestException(
            'Verify both the address and its domain first.',
          );
        await sender.$query(trx).patch({ isPrimary: true });
      },
    );
  }
}
