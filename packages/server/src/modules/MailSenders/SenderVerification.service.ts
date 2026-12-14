import { randomInt } from 'node:crypto';
import { compare, hash } from 'bcrypt';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Knex } from 'knex';
import { Mail } from '../Mail/Mail';
import { MailTransporter } from '../Mail/MailTransporter.service';
import { TENANCY_DB_CONNECTION } from '../Tenancy/TenancyDB/TenancyDB.constants';
import type { MailSenderRow } from './MailSenders.types';

const CODE_VALID_MS = 15 * 60 * 1000;
const RESEND_WAIT_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

@Injectable()
export class SenderVerification {
  /** Uses the organization's database and the platform relay for mailbox challenges. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly mailer: MailTransporter,
  ) {}

  /** Issues a single-use code through platform SMTP and invalidates it on delivery failure. */
  async send(id: number): Promise<void> {
    const sender = await this.getPending(id);
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const codeHash = await hash(code, 10);
    const changed = await this.db()<MailSenderRow>('mail_senders')
      .where({ id, verified: false })
      .where(
        /** Acquire the cooldown atomically, including the first request. */
        (query) =>
          query
            .whereNull('codeSentAt')
            .orWhere('codeSentAt', '<=', new Date(Date.now() - RESEND_WAIT_MS)),
      )
      .update({ codeHash, codeSentAt: new Date(), codeAttempts: 0 });
    if (!changed) {
      throw new HttpException(
        'Wait one minute before requesting another code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const mail = new Mail()
      .setTo(sender.email)
      .setSubject('Verify your sender address for Bigcapital')
      .setView('mail/VerifyMailSender.html')
      .setData({ code });
    try {
      await this.mailer.send(mail);
    } catch {
      await this.db()<MailSenderRow>('mail_senders')
        .where({ id, codeHash })
        .update({ codeHash: null, codeSentAt: null });
      throw new BadGatewayException(
        'Sender saved, but the verification email could not be sent. Check your email settings and resend the code.',
      );
    }
  }

  /** Counts attempts before comparison and only consumes the same unexpired code once. */
  async verify(id: number, code: string): Promise<void> {
    const { codeHash } = await this.getPending(id);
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

  /** Looks up the pending address exclusively in the active tenant. */
  private async getPending(id: number): Promise<MailSenderRow> {
    const sender = await this.db()<MailSenderRow>('mail_senders')
      .where({ id })
      .first();
    if (!sender) throw new NotFoundException('Sender not found.');
    if (sender.verified)
      throw new ConflictException('This email address is already verified.');
    return sender;
  }
}
