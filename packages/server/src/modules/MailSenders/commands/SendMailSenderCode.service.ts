import { randomInt } from 'node:crypto';
import { hash } from 'bcrypt';
import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Knex } from 'knex';
import { Mail } from '../../Mail/Mail';
import { MailTransporter } from '../../Mail/MailTransporter.service';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import type { MailSenderRow } from '../MailSenders.types';
import { getPendingMailSender } from '../queries/getPendingMailSender';

const RESEND_WAIT_MS = 60 * 1000;

@Injectable()
export class SendMailSenderCodeService {
  /** Uses the organization's database and the platform relay for mailbox challenges. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly mailer: MailTransporter,
  ) {}

  /** Issues a single-use code through platform SMTP and invalidates it on delivery failure. */
  async send(id: number): Promise<void> {
    const sender = await getPendingMailSender(this.db(), id);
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
}
