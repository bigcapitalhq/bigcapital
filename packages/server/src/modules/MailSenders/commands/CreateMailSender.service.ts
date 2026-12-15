import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../../Tenancy/TenancyDB/TenancyDB.constants';
import { MailSenderConfig } from '../MailSenderConfig.service';
import type { CreateMailSenderDto } from '../MailSenders.dto';
import type { MailDomainRow, MailSenderRow } from '../MailSenders.types';
import { SendMailSenderCodeService } from './SendMailSenderCode.service';

@Injectable()
export class CreateMailSenderService {
  /** Uses the tenant database and platform settings to register a mailbox. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly config: MailSenderConfig,
    private readonly verification: SendMailSenderCodeService,
  ) {}

  /** Adds a sender under its exact domain and commits before contacting the SMTP relay. */
  async create({ name, email: address }: CreateMailSenderDto): Promise<void> {
    const email = address.toLowerCase();
    const domain = email.split('@')[1];
    if (domain === this.config.fallbackEmail.toLowerCase().split('@')[1]) {
      throw new BadRequestException(
        'The platform sender domain is reserved. Use your organization’s own domain.',
      );
    }
    const id = await this.db().transaction(
      /** Reuse the tenant's domain for additional addresses and choose an initial primary. */
      async (trx) => {
        await trx<MailDomainRow>('mail_domains')
          .insert({ name: domain })
          .onConflict('name')
          .merge(['name']);
        const { id: domainId } = await trx<MailDomainRow>('mail_domains')
          .where({ name: domain })
          .first();
        let id: number;
        try {
          [id] = await trx<MailSenderRow>('mail_senders').insert({
            domainId,
            name,
            email,
          });
        } catch (error) {
          if (error.code === 'ER_DUP_ENTRY')
            throw new ConflictException('This sender already exists.');
          throw error;
        }
        const primary = await trx('mail_senders')
          .where({ isPrimary: true })
          .first();
        if (!primary) {
          try {
            await trx('mail_senders').where({ id }).update({ isPrimary: true });
          } catch (error) {
            // Another concurrent first sender may already have claimed the unique primary slot.
            if (error.code !== 'ER_DUP_ENTRY') throw error;
          }
        }
        return id;
      },
    );
    await this.verification.send(id);
  }
}
