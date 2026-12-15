import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import { verifiedMailSenders } from '../queries/verifiedMailSenders';

@Injectable()
export class SetPrimaryMailSenderService {
  /** Uses the active tenant connection for primary sender changes. */
  constructor(@Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex) {}

  /** Switches the organization's primary address in one transaction. */
  async setPrimary(id: number): Promise<void> {
    await this.db().transaction(
      /** Serialize primary changes and reject unverified choices. */
      async (trx) => {
        await trx('mail_senders')
          .where({ isPrimary: true })
          .update({ isPrimary: null });
        const sender = await verifiedMailSenders(trx)
          .where('s.id', id)
          .first()
          .forUpdate();
        if (!sender)
          throw new BadRequestException(
            'Verify both the address and its domain first.',
          );
        await trx('mail_senders').where({ id }).update({ isPrimary: true });
      },
    );
  }
}
