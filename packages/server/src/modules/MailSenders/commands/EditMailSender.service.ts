import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import type { MailSenderRow } from '../MailSenders.types';

@Injectable()
export class EditMailSenderService {
  /** Scopes display name changes to the active tenant. */
  constructor(@Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex) {}

  /** Only the display name is editable, so ownership cannot carry over to a new email. */
  async edit(id: number, name: string): Promise<void> {
    const changed = await this.db()<MailSenderRow>('mail_senders')
      .where({ id })
      .update({ name });
    if (!changed) throw new NotFoundException('Sender not found.');
  }
}
