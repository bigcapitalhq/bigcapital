import { compare } from 'bcrypt';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import type { MailSenderRow } from '../MailSenders.types';
import { getPendingMailSender } from '../queries/getPendingMailSender';

const CODE_VALID_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

@Injectable()
export class VerifyMailSenderService {
  /** Uses the active organization's database to verify mailbox ownership. */
  constructor(@Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex) {}

  /** Counts attempts before comparison and only consumes the same unexpired code once. */
  async verify(id: number, code: string): Promise<void> {
    const { codeHash } = await getPendingMailSender(this.db(), id);
    const invalid = new BadRequestException(
      'Invalid or expired verification code. Request a new code if needed.',
    );
    if (!codeHash) throw invalid;

    /** Restricts changes to the same pending challenge, even during a concurrent resend. */
    const challenge = () =>
      this.db()<MailSenderRow>('mail_senders')
        .where({ id, codeHash, verified: false })
        .where('codeSentAt', '>', new Date(Date.now() - CODE_VALID_MS));

    const counted = await challenge()
      .where('codeAttempts', '<', MAX_ATTEMPTS)
      .increment('codeAttempts');
    if (!counted || !(await compare(code, codeHash))) throw invalid;
    const verified = await challenge().update({
      verified: true,
      codeHash: null,
      codeSentAt: null,
      codeAttempts: 0,
    });
    if (!verified) throw invalid;
  }
}
