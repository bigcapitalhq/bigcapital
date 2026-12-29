import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailSender } from '../models/MailSender';

@Injectable()
export class EditMailSenderService {
  /**
   * Scopes display name changes to the active tenant.
   */
  constructor(
    @Inject(MailSender.name)
    private readonly mailSenderModel: TenantModelProxy<typeof MailSender>,
  ) {}

  /**
   * Only the display name is editable, so ownership cannot carry over to a new email.
   */
  async edit(id: number, name: string): Promise<void> {
    const changed = await this.mailSenderModel()
      .query()
      .findById(id)
      .patch({ name });
    if (!changed) throw new NotFoundException('Sender not found.');
  }
}
