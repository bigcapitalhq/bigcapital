import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailSenderConfig } from '../MailSenderConfig.service';
import { SyncMailDomainService } from '../commands/SyncMailDomain.service';
import { MailSender } from '../models/MailSender';

@Injectable()
export class ResolveMailSenderService {
  private readonly logger = new Logger(ResolveMailSenderService.name);

  /**
   * Checks the tenant and provider before allowing custom delivery.
   */
  constructor(
    @Inject(MailSender.name)
    private readonly mailSenderModel: TenantModelProxy<typeof MailSender>,
    private readonly config: MailSenderConfig,
    private readonly domainSync: SyncMailDomainService,
  ) {}

  /**
   * Confirms the queued selection and live domain status before allowing a custom From header.
   */
  async resolveSender(
    email: string,
  ): Promise<{ address: string; name: string } | null> {
    if (!this.config.enabled) return null;
    const senders = this.mailSenderModel();
    const sender = await senders
      .query()
      .modify('deliverable')
      .findOne({ email });
    if (
      !sender?.domain ||
      sender.email !== email ||
      !email.endsWith('@' + sender.domain.name)
    )
      return null;
    try {
      const verified = await this.domainSync.sync(sender.domain);
      if (!verified) return null;
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      this.logger.warn(
        'Could not confirm the sending domain. Using platform SMTP.',
      );
      return null;
    }
    const current = await senders
      .query()
      .modify('deliverable')
      .where('domain.resendId', sender.domain.resendId)
      .findById(sender.id);
    return current ? { address: current.email, name: current.name } : null;
  }
}
