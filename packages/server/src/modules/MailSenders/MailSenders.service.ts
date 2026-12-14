import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Knex } from 'knex';
import { TENANCY_DB_CONNECTION } from '../Tenancy/TenancyDB/TenancyDB.constants';
import type { AddressItem } from '../MailNotification/MailNotification.types';
import type {
  CreateMailSenderDto,
  MailDomainDto,
  MailSenderSettingsDto,
} from './MailSenders.dto';
import type { MailDomainRow, MailSenderRow } from './MailSenders.types';
import { ResendDomains } from './ResendDomains.service';
import { SenderVerification } from './SenderVerification.service';

@Injectable()
export class MailSendersService {
  private readonly logger = new Logger(MailSendersService.name);
  private readonly fallbackEmail: string;

  /** Reads the platform address used when custom delivery is unavailable. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly db: () => Knex,
    private readonly provider: ResendDomains,
    private readonly verification: SenderVerification,
    config: ConfigService,
  ) {
    const from = config.get('mail.from');
    this.fallbackEmail =
      (typeof from === 'string' ? from : from?.address) || '';
  }

  /** Both transports are needed to verify a mailbox and deliver custom email. */
  get enabled(): boolean {
    return this.provider.enabled && Boolean(this.fallbackEmail);
  }

  /** Returns only display fields and public DNS records from the current tenant. */
  async getSettings(): Promise<MailSenderSettingsDto> {
    const settings: MailSenderSettingsDto = {
      enabled: this.enabled,
      fallbackEmail: this.fallbackEmail,
      domains: [],
    };
    if (!this.enabled) return settings;

    const [domains, senders] = await Promise.all([
      this.db()<MailDomainRow>('mail_domains').orderBy('id'),
      this.db()<MailSenderRow>('mail_senders')
        .select('id', 'domainId', 'name', 'email', 'verified', 'isPrimary')
        .orderBy('id'),
    ]);
    const byId = new Map<number, MailDomainDto>();
    for (const { id, name, status, records } of domains) {
      byId.set(id, {
        id,
        name,
        status,
        records:
          typeof records === 'string' ? JSON.parse(records) : (records ?? []),
        senders: [],
      });
    }
    for (const { id, name, email, verified, isPrimary, domainId } of senders) {
      byId.get(domainId)?.senders.push({
        id,
        name,
        email,
        verified: Boolean(verified),
        primary: Boolean(isPrimary),
      });
    }
    settings.domains = Array.from(byId.values());
    return settings;
  }

  /** Adds a sender under its exact domain and commits before contacting the SMTP relay. */
  async create({
    name,
    email,
  }: CreateMailSenderDto): Promise<MailSenderSettingsDto> {
    email = email.toLowerCase();
    const domain = email.split('@')[1];
    if (domain === this.fallbackEmail.toLowerCase().split('@')[1]) {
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
    return this.resendCode(id);
  }

  /** Only the display name is editable, so ownership cannot carry over to a new email. */
  async edit(id: number, name: string): Promise<MailSenderSettingsDto> {
    const changed = await this.db()<MailSenderRow>('mail_senders')
      .where({ id })
      .update({ name });
    if (!changed) throw new NotFoundException('Sender not found.');
    return this.getSettings();
  }

  /** Sends a replacement code using the stored address. */
  async resendCode(id: number): Promise<MailSenderSettingsDto> {
    await this.verification.send(id);
    return this.getSettings();
  }

  /** Confirms a mailbox without changing its domain's DNS state. */
  async verifySender(id: number, code: string): Promise<MailSenderSettingsDto> {
    await this.verification.verify(id, code);
    return this.getSettings();
  }

  /** Switches the organization's primary address in one transaction. */
  async setPrimary(id: number): Promise<MailSenderSettingsDto> {
    await this.db().transaction(
      /** Serialize primary changes and reject unverified choices. */
      async (trx) => {
        await trx('mail_senders')
          .where({ isPrimary: true })
          .update({ isPrimary: null });
        const sender = await this.verifiedQuery(trx)
          .where('s.id', id)
          .first()
          .forUpdate();
        if (!sender)
          throw new BadRequestException(
            'Verify both the address and its domain first.',
          );
        await trx('mail_senders').where({ id }).update({ isPrimary: true });
      },
    );
    return this.getSettings();
  }

  /** Releases the external domain when deleting its last sender. */
  async remove(id: number): Promise<MailSenderSettingsDto> {
    await this.db().transaction(
      /** Lock the domain throughout deletion so a concurrent add cannot lose its domain. */
      async (trx) => {
        const existing = await trx<MailSenderRow>('mail_senders')
          .where({ id })
          .first();
        if (!existing) throw new NotFoundException('Sender not found.');
        const domain = await this.getDomain(existing.domainId, trx);
        const sender = await trx<MailSenderRow>('mail_senders')
          .where({ id })
          .first()
          .forUpdate();
        if (!sender) throw new NotFoundException('Sender not found.');
        await trx('mail_senders').where({ id }).delete();
        const other = await trx('mail_senders')
          .where({ domainId: domain.id })
          .first()
          .forUpdate();
        if (sender.isPrimary) {
          const next =
            (await this.verifiedQuery(trx)
              .orderBy('s.id')
              .first()
              .forUpdate()) ??
            (await trx('mail_senders').orderBy('id').first().forUpdate());
          if (next)
            await trx('mail_senders')
              .where({ id: next.id })
              .update({ isPrimary: true });
        }
        if (!other) {
          await trx('mail_domains').where({ id: domain.id }).delete();
          if (domain.resendId) await this.provider.remove(domain.resendId);
        }
      },
    );
    return this.getSettings();
  }

  /** Registers only domains for which this organization has proved mailbox access. */
  async connect(id: number): Promise<MailSenderSettingsDto> {
    await this.db().transaction(
      /** Serialize connect and disconnect calls for one local domain. */
      async (trx) => {
        const domain = await this.getDomain(id, trx);
        if (domain.resendId) return;
        const verified = await trx('mail_senders')
          .where({ domainId: id, verified: true })
          .first();
        if (!verified)
          throw new BadRequestException(
            'Verify a sender address on this domain first.',
          );
        const created = await this.provider.create(domain.name);
        await trx('mail_domains')
          .where({ id })
          .update({
            resendId: created.id,
            status: created.status,
            records: JSON.stringify(created.records),
          });
      },
    );
    return this.getSettings();
  }

  /** Syncs the provider response, optionally triggering a new verification first. */
  async refresh(id: number, verify = false): Promise<MailSenderSettingsDto> {
    const domain = await this.getDomain(id);
    if (!domain.resendId)
      throw new BadRequestException('Connect this domain first.');
    await this.sync(domain, verify);
    return this.getSettings();
  }

  /** Removes the provider registration while preserving the organization's verified inboxes. */
  async disconnect(id: number): Promise<MailSenderSettingsDto> {
    await this.db().transaction(
      /** Preserve the provider ID for retries if Resend is unavailable. */
      async (trx) => {
        const domain = await this.getDomain(id, trx);
        if (domain.resendId) await this.provider.remove(domain.resendId);
        await trx('mail_domains')
          .where({ id })
          .update({ resendId: null, status: 'unconnected', records: null });
      },
    );
    return this.getSettings();
  }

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

  /** Supplies verified choices to customer mail composers without exposing DNS settings. */
  async getVerifiedSenders(): Promise<AddressItem[]> {
    if (!this.enabled) return [];
    const senders = await this.verifiedQuery(this.db()).orderBy('s.id');
    return senders.map(
      /** Use the saved display name and normalize the database boolean. */
      (sender) => ({
        mail: sender.email,
        label: sender.name,
        primary: Boolean(sender.isPrimary),
      }),
    );
  }

  /** Confirms the queued selection and live domain status before allowing a custom From header. */
  async resolveSender(
    email: string,
  ): Promise<{ address: string; name: string } | null> {
    if (!this.enabled) return null;
    const sender = await this.verifiedQuery(this.db())
      .where('s.email', email)
      .first();
    if (
      !sender ||
      sender.email !== email ||
      !email.endsWith('@' + sender.domainName)
    )
      return null;
    try {
      const verified = await this.sync({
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
    const current = await this.verifiedQuery(this.db())
      .where({ 's.id': sender.id, 'd.resendId': sender.resendId })
      .first();
    return current ? { address: current.email, name: current.name } : null;
  }

  /** Centralizes the address and domain checks used by selection and delivery. */
  private verifiedQuery(db: Knex) {
    return db('mail_senders as s')
      .join('mail_domains as d', 'd.id', 's.domainId')
      .where({ 's.verified': true, 'd.status': 'verified' })
      .whereNotNull('d.resendId')
      .select(
        's.id',
        's.name',
        's.email',
        's.isPrimary',
        's.domainId',
        'd.resendId',
        'd.name as domainName',
      );
  }

  /** Resolves local IDs to provider IDs only through the active tenant's database. */
  private async getDomain(
    id: number,
    trx?: Knex.Transaction,
  ): Promise<MailDomainRow> {
    const query = (trx ?? this.db())<MailDomainRow>('mail_domains')
      .where({ id })
      .first();
    const domain = await (trx ? query.forUpdate() : query);
    if (!domain) throw new NotFoundException('Domain not found.');
    return domain;
  }

  /** A stale result cannot restore a disconnected or replaced registration. */
  private async sync(
    domain: Pick<MailDomainRow, 'id' | 'name' | 'resendId'>,
    verify = false,
  ): Promise<boolean> {
    const result = await this.provider.get(
      domain.resendId,
      domain.name,
      verify,
    );
    await this.db()<MailDomainRow>('mail_domains')
      .where({ id: domain.id, resendId: domain.resendId })
      .update(
        result
          ? { status: result.status, records: JSON.stringify(result.records) }
          : { status: 'missing', records: null, resendId: null },
      );
    return result?.status === 'verified';
  }
}
