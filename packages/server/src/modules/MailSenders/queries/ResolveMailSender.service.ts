import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import { MailSenderConfig } from '../MailSenderConfig.service';
import { SyncMailDomainService } from '../commands/SyncMailDomain.service';
import { verifiedMailSenders } from './verifiedMailSenders';

@Injectable()
export class ResolveMailSenderService {
  private readonly logger = new Logger(ResolveMailSenderService.name);

  /** Checks the tenant and provider before allowing custom delivery. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly config: MailSenderConfig,
    private readonly domainSync: SyncMailDomainService,
  ) {}

  /** Confirms the queued selection and live domain status before allowing a custom From header. */
  async resolveSender(
    email: string,
  ): Promise<{ address: string; name: string } | null> {
    if (!this.config.enabled) return null;
    const sender = await verifiedMailSenders(this.db())
      .where('s.email', email)
      .first();
    if (
      !sender ||
      sender.email !== email ||
      !email.endsWith('@' + sender.domainName)
    )
      return null;
    try {
      const verified = await this.domainSync.sync({
        id: sender.domainId,
        name: sender.domainName,
        resendId: sender.resendId,
      });
      if (!verified) return null;
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      this.logger.warn(
        'Could not confirm the sending domain. Using platform SMTP.',
      );
      return null;
    }
    const current = await verifiedMailSenders(this.db())
      .where('s.id', sender.id)
      .where('d.resendId', sender.resendId)
      .first();
    return current ? { address: current.email, name: current.name } : null;
  }
}
