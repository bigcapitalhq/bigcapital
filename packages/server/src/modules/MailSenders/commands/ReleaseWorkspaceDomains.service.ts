import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import type { MailDomainRow } from '../MailSenders.types';
import { ResendDomains } from '../ResendDomains.service';

@Injectable()
export class ReleaseWorkspaceDomainsService {
  private readonly logger = new Logger(ReleaseWorkspaceDomainsService.name);

  /** Uses the deleting workspace’s database to find its provider registrations. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly provider: ResendDomains,
  ) {}

  /** Releases provider registrations before the workspace database is dropped. */
  async releaseWorkspaceDomains(): Promise<void> {
    let domains: Pick<MailDomainRow, 'resendId'>[];
    try {
      domains = await this.db()<MailDomainRow>('mail_domains')
        .whereNotNull('resendId')
        .select('resendId');
    } catch (error) {
      // Workspaces created before this migration may be deleted before they are upgraded.
      if (error.code === 'ER_NO_SUCH_TABLE') return;
      throw error;
    }
    for (const domain of domains) {
      try {
        await this.provider.remove(domain.resendId);
      } catch {
        // A provider outage must not prevent an owner from deleting their workspace.
        this.logger.error(
          'Manual cleanup needed for Resend domain ' + domain.resendId,
        );
      }
    }
  }
}
