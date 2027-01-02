import { randomBytes, randomInt } from 'node:crypto';
import { inboxPrefixLimit, parseInboxAlias } from '@bigcapital/utils';
import { compare, hash } from 'bcrypt';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { Mail } from '@/modules/Mail/Mail';
import { MailTransporter } from '@/modules/Mail/MailTransporter.service';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import type { ITenantUserEditedPayload } from '@/modules/UsersModule/Users.types';
import { inboxConfig, type InboxConfig } from './DocumentInbox.config';
import { InboxAccess } from './InboxAccess.service';
import { DocumentInbox } from './models/DocumentInbox';

const clearChallenge = {
  codeEmail: null,
  codeHash: null,
  codeSentAt: null,
  codeAttempts: 0,
};
const manual = {
  ...clearChallenge,
  automaticEmail: null,
  automaticSince: null,
};

/** Bind automatic filing to both a confirmed mailbox and the time the user opted in. */
export function automaticAllowed(
  inbox: DocumentInbox,
  email: string,
  receivedAt: Date,
): boolean {
  return Boolean(
    inbox.enabled &&
      inbox.automaticEmail === email &&
      inbox.automaticSince &&
      inbox.automaticSince <= receivedAt,
  );
}

@Injectable()
export class InboxSettings {
  /** Access only the route of the authenticated membership and use the platform mail relay for codes. */
  constructor(
    @Inject(inboxConfig.KEY) private readonly config: InboxConfig,
    @Inject(DocumentInbox.name) private readonly inboxes: typeof DocumentInbox,
    private readonly access: InboxAccess,
    private readonly mailer: MailTransporter,
  ) {}

  /** Create an opaque alias, keeping an existing route stable on repeated setup requests. */
  async create(): Promise<void> {
    this.requireEnabled();
    const { membershipId } = this.access.current();
    await this.inboxes
      .query()
      .insert({ membershipId, alias: this.newAlias() })
      .onConflict('membershipId')
      .ignore();
  }

  /** Keep the server-issued suffix and reject a concurrent rotation or suspension. */
  async updatePrefix(prefix: string): Promise<void> {
    this.requireEnabled();
    const { id, alias, enabled } = this.access.currentInbox();
    const current = parseInboxAlias(alias);
    if (!enabled || !current) throw new ConflictException('Inbox unavailable.');
    if (prefix.length > inboxPrefixLimit(this.config.domain)) {
      throw new BadRequestException('Inbox address is too long.');
    }
    const next = prefix.toLowerCase() + '-' + current.suffix;
    if (next === alias) return;
    const changed = await this.inboxes
      .query()
      .where({ id, alias, enabled: true })
      .patch({ alias: next });
    if (!changed) throw new ConflictException('Inbox address changed.');
  }

  /** Rotate the address or change intake without removing previously received files. */
  async update(
    action: 'rotate' | 'enable' | 'disable' | 'manual',
  ): Promise<void> {
    const { id, alias } = this.access.currentInbox();
    if (action === 'rotate' || action === 'enable') this.requireEnabled();
    if (action === 'rotate') {
      const changed = await this.inboxes
        .query()
        .where({ id, alias })
        .patch({ alias: this.newAlias(parseInboxAlias(alias)?.prefix) });
      if (!changed) throw new ConflictException('Inbox address changed.');
      return;
    }
    const patch =
      action === 'manual' ? manual : { enabled: action === 'enable' };
    await this.inboxes.query().findById(id).patch(patch);
  }

  /** Issue a rate-limited single-use challenge to the account email, never to a submitted address. */
  async sendCode(): Promise<void> {
    this.requireEnabled(true);
    const { email } = this.access.current();
    const { id } = this.access.currentInbox();
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const codeHash = await hash(code, 10);
    const changed = await this.inboxes
      .query()
      .where({ id, enabled: true })
      .where(
        /** Serialize requests for a fresh code across tabs and API replicas. */
        (query) =>
          query
            .whereNull('codeSentAt')
            .orWhere('codeSentAt', '<=', new Date(Date.now() - 60000)),
      )
      .patch({
        codeHash,
        codeEmail: email,
        codeSentAt: new Date(),
        codeAttempts: 0,
      });
    if (!changed)
      throw new HttpException(
        'Wait one minute before requesting another code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const mail = new Mail()
      .setTo(email)
      .setSubject('Confirm automatic filing in Bigcapital')
      .setView('mail/VerifyDocumentInbox.html')
      .setData({ code });
    try {
      await this.mailer.send(mail);
    } catch {
      await this.inboxes.query().where({ id, codeHash }).patch(clearChallenge);
      throw new BadGatewayException('Could not send the verification email.');
    }
  }

  /** Pin the confirmation to the same unexpired, unused challenge even if two tabs race. */
  async verify(code: string): Promise<void> {
    this.requireEnabled(true);
    const { email } = this.access.current();
    const { id, codeHash } = this.access.currentInbox();
    const invalid = new BadRequestException(
      'Invalid or expired verification code.',
    );
    if (!codeHash) throw invalid;
    /** Reject verification if the user disabled the address or replaced the code. */
    const challenge = () =>
      this.inboxes
        .query()
        .where({ id, enabled: true, codeHash, codeEmail: email })
        .where('codeSentAt', '>', new Date(Date.now() - 15 * 60000));
    const counted = await challenge()
      .where('codeAttempts', '<', 5)
      .increment('codeAttempts', 1);
    if (!counted || !(await compare(code, codeHash))) throw invalid;
    const changed = await challenge().patch({
      ...clearChallenge,
      automaticEmail: email,
      automaticSince: new Date(),
    });
    if (!changed) throw invalid;
  }

  /** Revoke challenges and filing permissions on every membership when the account email changes. */
  @OnEvent(events.tenantUser.onEdited)
  async onUserEdited({
    tenantUser,
    oldTenantUser,
  }: ITenantUserEditedPayload): Promise<void> {
    if (!tenantUser.systemUserId || tenantUser.email === oldTenantUser.email)
      return;
    await this.inboxes
      .query()
      .whereIn(
        'membershipId',
        UserTenant.query()
          .select('id')
          .where({ userId: tenantUser.systemUserId }),
      )
      .patch(manual);
  }

  /** Invalidate a previous mailbox confirmation when the account address changes. */
  async revokeChangedEmail(inbox: DocumentInbox, email: string): Promise<void> {
    if (inbox.automaticEmail && inbox.automaticEmail !== email) {
      await this.inboxes
        .query()
        .where({ id: inbox.id, automaticEmail: inbox.automaticEmail })
        .patch(manual);
    }
  }

  /** Generate a fresh private suffix while retaining the member's chosen prefix on rotation. */
  private newAlias(prefix = 'docs'): string {
    return prefix + '-' + randomBytes(16).toString('hex');
  }

  /** Leave existing review and discard available when the installation pauses receipt. */
  private requireEnabled(automatic = false): void {
    if (!this.config.enabled || (automatic && !this.config.allowAutomatic))
      throw new ServiceUnavailableException(
        'Receiving documents by email is disabled.',
      );
  }
}
