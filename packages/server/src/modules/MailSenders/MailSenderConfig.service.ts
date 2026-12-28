import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ResendDomains } from './ResendDomains.service';

@Injectable()
export class MailSenderConfig {
  readonly fallbackEmail: string;

  /**
   * Reads the platform address used when custom delivery is unavailable.
   */
  constructor(
    private readonly provider: ResendDomains,
    config: ConfigService,
  ) {
    const from = config.get<string | { address: string }>('mail.from');
    this.fallbackEmail =
      (typeof from === 'string' ? from : from?.address) || '';
  }

  /**
   * Both transports are needed to verify a mailbox and deliver custom email.
   */
  get enabled(): boolean {
    return this.provider.enabled && Boolean(this.fallbackEmail);
  }
}
