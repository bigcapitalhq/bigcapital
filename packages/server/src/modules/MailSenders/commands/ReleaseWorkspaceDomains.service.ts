import { Inject, Injectable, Logger } from '@nestjs/common';
import { DBError } from 'objection';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailDomain } from '../models/MailDomain';
import { ResendDomains } from '../ResendDomains.service';

@Injectable()
export class ReleaseWorkspaceDomainsService {
  private readonly logger = new Logger(ReleaseWorkspaceDomainsService.name);

  /**
   * Uses the deleting workspace’s database to find its provider registrations.
   */
  constructor(
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
    private readonly provider: ResendDomains,
  ) {}

  /**
   * Releases provider registrations before the workspace database is dropped.
   */
  async releaseWorkspaceDomains(): Promise<void> {
    let domains: MailDomain[];
    try {
      domains = await this.mailDomainModel()
        .query()
        .modify('connected')
        .select('resendId');
    } catch (error) {
      // Workspaces created before this migration may be deleted before they are upgraded.
      if (
        error instanceof DBError &&
        'code' in error.nativeError &&
        error.nativeError.code === 'ER_NO_SUCH_TABLE'
      )
        return;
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
