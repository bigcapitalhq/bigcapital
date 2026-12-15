import { BadRequestException, Injectable } from '@nestjs/common';
import { GetMailDomainService } from '../queries/GetMailDomain.service';
import { SyncMailDomainService } from './SyncMailDomain.service';

@Injectable()
export class RefreshMailDomainService {
  /** Resolves tenant domain IDs before requesting a provider update. */
  constructor(
    private readonly domains: GetMailDomainService,
    private readonly domainSync: SyncMailDomainService,
  ) {}

  /** Syncs the provider response, optionally triggering a new verification first. */
  async refresh(id: number, verify = false): Promise<void> {
    const domain = await this.domains.getDomain(id);
    if (!domain.resendId)
      throw new BadRequestException('Connect this domain first.');
    await this.domainSync.sync(domain, verify);
  }
}
