import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { UniqueViolationError } from 'objection';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MailSenderConfig } from '../MailSenderConfig.service';
import type { CreateMailSenderDto } from '../MailSenders.dto';
import { MailDomain } from '../models/MailDomain';
import { MailSender } from '../models/MailSender';
import { SendMailSenderCodeService } from './SendMailSenderCode.service';

@Injectable()
export class CreateMailSenderService {
  /**
   * Uses the tenant database and platform settings to register a mailbox.
   */
  constructor(
    @Inject(MailDomain.name)
    private readonly mailDomainModel: TenantModelProxy<typeof MailDomain>,
    @Inject(MailSender.name)
    private readonly mailSenderModel: TenantModelProxy<typeof MailSender>,
    private readonly config: MailSenderConfig,
    private readonly verification: SendMailSenderCodeService,
  ) {}

  /**
   * Adds a sender under its exact domain and commits before contacting the SMTP relay.
   */
  async create({ name, email: address }: CreateMailSenderDto): Promise<void> {
    const email = address.toLowerCase();
    const domain = email.split('@')[1];

    if (domain === this.config.fallbackEmail.toLowerCase().split('@')[1]) {
      throw new BadRequestException(
        'The platform sender domain is reserved. Use your organization’s own domain.',
      );
    }
    const domains = this.mailDomainModel();
    const senders = this.mailSenderModel();

    const id = await senders.transaction(
      /**
       * Reuse the tenant's domain for additional addresses and choose an initial primary.
       */
      async (trx) => {
        await domains
          .query(trx)
          .insert({ name: domain })
          .onConflict('name')
          .merge(['name']);
        const { id: domainId } = await domains
          .query(trx)
          .findOne({ name: domain });
        let sender: MailSender;
        try {
          sender = await senders.query(trx).insert({ domainId, name, email });
        } catch (error) {
          if (error instanceof UniqueViolationError)
            throw new ConflictException('This sender already exists.');
          throw error;
        }
        const primary = await senders.query(trx).modify('primary').first();
        if (!primary) {
          try {
            await sender.$query(trx).patch({ isPrimary: true });
          } catch (error) {
            // Another concurrent first sender may already have claimed the unique primary slot.
            if (!(error instanceof UniqueViolationError)) throw error;
          }
        }
        return sender.id;
      },
    );
    await this.verification.send(id);
  }
}
