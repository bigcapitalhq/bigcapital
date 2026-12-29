import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import { Mail } from '../Mail/Mail';
import type { IMailAttachment } from '../Mail/Mail.types';
import { MailTransporter } from '../Mail/MailTransporter.service';
import type {
  AddressItem,
  CommonMailOptions,
} from '../MailNotification/MailNotification.types';
import { MailSendersService } from '../MailSenders/MailSenders.service';
import { TenancyContext } from '../Tenancy/TenancyContext.service';

@Injectable()
export class MailTenancy {
  private readonly platformAddress: string;
  private readonly resend?: Transporter;

  /**
   * Keeps custom-domain delivery separate from the default SMTP relay.
   */
  constructor(
    private readonly tenancyContext: TenancyContext,
    config: ConfigService,
    private readonly sendersService: MailSendersService,
    private readonly platform: MailTransporter,
  ) {
    const from = config.get('mail.from');
    this.platformAddress = typeof from === 'string' ? from : from?.address;
    const apiKey = config.get<string>('mail.resendApiKey');
    if (apiKey && this.platformAddress) {
      this.resend = createTransport({
        host: 'smtp.resend.com',
        port: 465,
        secure: true,
        auth: { user: 'resend', pass: apiKey },
      });
    }
  }

  /**
   * Lists verified organization senders and the platform fallback for the composer.
   */
  public async senders(): Promise<AddressItem[]> {
    if (!this.platformAddress) return [];

    const [tenantMetadata, senders] = await Promise.all([
      this.tenancyContext.getTenantMetadata(),
      this.resend ? this.sendersService.getVerifiedSenders() : [],
    ]);

    return [
      ...senders,
      {
        mail: this.platformAddress,
        label: tenantMetadata.name,
        primary: !senders.some(
          /**
           * Prefer the verified primary address when one is configured.
           */
          (sender) => sender.primary,
        ),
      },
    ];
  }

  /**
   * Rechecks a queued selection in the active organization before using its identity.
   */
  public async send(
    { subject, message, to, cc, bcc, from }: CommonMailOptions,
    attachments: IMailAttachment[] = [],
  ): Promise<void> {
    const mail = new Mail()
      .setSubject(subject)
      .setTo(to)
      .setCC(cc)
      .setBCC(bcc)
      .setContent(message)
      .setAttachments(attachments);
    const selected = from.length === 1 ? from[0] : undefined;
    if (
      this.resend &&
      typeof selected === 'string' &&
      selected !== this.platformAddress
    ) {
      const sender = await this.sendersService.resolveSender(selected);
      if (sender) {
        await this.resend.sendMail({ ...mail.mailOptions, from: sender });
        return;
      }
    }

    if (!this.platformAddress) {
      throw new Error('No verified sender or platform email address available');
    }
    await this.platform.send(mail);
  }
}
