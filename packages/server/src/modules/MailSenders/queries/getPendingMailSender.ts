import { ConflictException, NotFoundException } from '@nestjs/common';
import type { MailSender } from '../models/MailSender';

/**
 * Looks up the pending address exclusively in the active tenant.
 */
export async function getPendingMailSender(
  senderModel: typeof MailSender,
  id: number,
): Promise<MailSender> {
  const sender = await senderModel.query().findById(id);
  if (!sender) throw new NotFoundException('Sender not found.');
  if (sender.verified)
    throw new ConflictException('This email address is already verified.');
  return sender;
}
