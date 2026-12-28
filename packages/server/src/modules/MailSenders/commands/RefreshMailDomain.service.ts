import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailDomain } from '../models/MailDomain';
import { SyncMailDomainService } from './SyncMailDomain.service';

@Injectable()
export class RefreshMailDomainService {
  /**
   * Resolves tenant domain IDs before requesting a provider update.
   */
  constructor(
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
    private readonly domainSync: SyncMailDomainService,
  ) {}

  /**
   * Syncs the provider response, optionally triggering a new verification first.
   */
  async refresh(id: number, verify = false): Promise<void> {
    const domain = await this.mailDomainModel().query().findById(id);

    if (!domain) {
      throw new NotFoundException('Domain not found.');
    }
    if (!domain.resendId)
      throw new BadRequestException('Connect this domain first.');
    await this.domainSync.sync(domain, verify);
  }
}
