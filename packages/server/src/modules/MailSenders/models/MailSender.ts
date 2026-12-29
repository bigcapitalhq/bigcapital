import { Model, type QueryBuilder } from 'objection';
import { BaseModel } from '@/models/Model';
import type { MailDomain } from './MailDomain';

export class MailSender extends BaseModel {
  domainId!: number;
  name!: string;
  email!: string;
  verified!: boolean;
  isPrimary!: boolean | null;
  codeHash!: string | null;
  codeSentAt!: Date | null;
  codeAttempts!: number;
  domain?: MailDomain;

  // Keep first() queries from locking every candidate when choosing a primary.
  static useLimitInFirst = true;

  /**
   * Stores the active organization's sender addresses.
   */
  static get tableName() {
    return 'mail_senders';
  }

  /**
   * Links each mailbox to its sending domain.
   */
  static get relationMappings() {
    const { MailDomain } = require('./MailDomain');
    return {
      domain: {
        relation: Model.BelongsToOneRelation,
        modelClass: MailDomain,
        join: {
          from: 'mail_senders.domainId',
          to: 'mail_domains.id',
        },
      },
    };
  }

  /**
   * Defines sender visibility, delivery eligibility and verification conditions.
   */
  static get modifiers() {
    return {
      /**
       * Excludes private verification fields from sender preferences.
       */
      forSettings(query: QueryBuilder<MailSender>) {
        query
          .select('id', 'domainId', 'name', 'email', 'verified', 'isPrimary')
          .modify('inCreationOrder');
      },
      /**
       * Keeps selection deterministic when the sending domain is joined.
       */
      inCreationOrder(query: QueryBuilder<MailSender>) {
        query.orderBy(MailSender.ref('id'));
      },
      /**
       * Selects the organization's current primary sender.
       */
      primary(query: QueryBuilder<MailSender>) {
        query.where('isPrimary', true);
      },
      /**
       * Checks mailbox ownership independently of domain verification.
       */
      mailboxVerified(query: QueryBuilder<MailSender>) {
        query.where('verified', true);
      },
      /**
       * Requires both a verified mailbox and an active verified domain.
       */
      deliverable(query: QueryBuilder<MailSender>) {
        // Keep domain filters on the outer query so FOR UPDATE locks both rows.
        query
          .modify('mailboxVerified')
          .withGraphJoined('domain', { joinOperation: 'innerJoin' })
          .where('domain.status', 'verified')
          .whereNotNull('domain.resendId')
          .select('mail_senders.id', 'mail_senders.name', 'email', 'isPrimary');
      },
      /**
       * Restricts verification changes to mailboxes still awaiting confirmation.
       */
      pending(query: QueryBuilder<MailSender>) {
        query.where('verified', false);
      },
      /**
       * Acquires the resend cooldown in the same statement that stores the new code.
       */
      canResend(query: QueryBuilder<MailSender>, cutoff: Date) {
        query.modify('pending').where(
          /**
           * Allow a first code or a replacement after the cooldown.
           */
          (builder) =>
            builder.whereNull('codeSentAt').orWhere('codeSentAt', '<=', cutoff),
        );
      },
      /**
       * Pins an attempt or confirmation to the same unexpired challenge.
       */
      activeChallenge(
        query: QueryBuilder<MailSender>,
        codeHash: string,
        cutoff: Date,
      ) {
        query
          .modify('pending')
          .where({ codeHash })
          .where('codeSentAt', '>', cutoff);
      },
    };
  }
}
