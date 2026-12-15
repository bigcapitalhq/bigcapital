import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Knex } from 'knex';
import type { MailSenderRow } from '../MailSenders.types';

/** Looks up the pending address exclusively in the active tenant. */
export async function getPendingMailSender(
  db: Knex,
  id: number,
): Promise<MailSenderRow> {
  const sender = await db<MailSenderRow>('mail_senders').where({ id }).first();
  if (!sender) throw new NotFoundException('Sender not found.');
  if (sender.verified)
    throw new ConflictException('This email address is already verified.');
  return sender;
}
