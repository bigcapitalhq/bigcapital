import { Injectable } from '@nestjs/common';
import type { MailDomain } from '../models/MailDomain';
import { ResendDomains } from '../ResendDomains.service';

@Injectable()
export class SyncMailDomainService {
  /**
   * Retrieves the latest verification state from the domain provider.
   */
  constructor(private readonly provider: ResendDomains) {}

  /**
   * Updates DNS status only if the same provider registration is still connected.
   */
  async sync(domain: MailDomain, verify = false): Promise<boolean> {
    const result = await this.provider.get(
      domain.resendId,
      domain.name,
      verify,
    );
    await domain
      .$query()
      .where({ resendId: domain.resendId })
      .patch(
        result
          ? { status: result.status, records: result.records }
          : { status: 'missing', records: null, resendId: null },
      );
    return result?.status === 'verified';
  }
}
