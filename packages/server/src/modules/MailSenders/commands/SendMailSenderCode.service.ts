import { randomInt } from 'node:crypto';
import { hash } from 'bcrypt';
import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { Mail } from '../../Mail/Mail';
import { MailTransporter } from '../../Mail/MailTransporter.service';
import { RESEND_WAIT_MS } from '../constants';
import { MailSender } from '../models/MailSender';
import { getPendingMailSender } from '../queries/getPendingMailSender';

@Injectable()
export class SendMailSenderCodeService {
  /**
   * Uses the organization's database and the platform relay for mailbox challenges.
   */
  constructor(
    @Inject(MailSender.name)
    private readonly mailSenderModel: TenantModelProxy<typeof MailSender>,
    private readonly mailer: MailTransporter,
  ) {}

  /**
   * Issues a single-use code through platform SMTP and invalidates it on delivery failure.
   */
  async send(id: number): Promise<void> {
    const senderModel = this.mailSenderModel();
    const sender = await getPendingMailSender(senderModel, id);
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const codeHash = await hash(code, 10);
    const changed = await senderModel
      .query()
      .where({ id })
      .modify('canResend', new Date(Date.now() - RESEND_WAIT_MS))
      .patch({ codeHash, codeSentAt: new Date(), codeAttempts: 0 });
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
      await senderModel
        .query()
        .where({ id, codeHash })
        .patch({ codeHash: null, codeSentAt: null });
      throw new BadGatewayException(
        'Sender saved, but the verification email could not be sent. Check your email settings and resend the code.',
      );
    }
  }
}
