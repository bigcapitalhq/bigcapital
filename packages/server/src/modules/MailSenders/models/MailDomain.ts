import { Model, type QueryBuilder } from 'objection';
import { BaseModel } from '@/models/Model';
import type { MailDnsRecordDto } from '../MailSenders.dto';
import type { MailSender } from './MailSender';

export class MailDomain extends BaseModel {
  name!: string;
  status!: string;
  resendId!: string | null;
  records!: MailDnsRecordDto[] | null;
  senders?: MailSender[];

  /**
   * Stores the active organization's sending domains.
   */
  static get tableName() {
    return 'mail_domains';
  }

  /**
   * Serializes DNS records when writing and restores the array when reading.
   */
  static get jsonAttributes() {
    return ['records'];
  }

  /**
   * Groups the organization's mailboxes under their exact domain.
   */
  static get relationMappings() {
    const { MailSender } = require('./MailSender');
    return {
      senders: {
        relation: Model.HasManyRelation,
        modelClass: MailSender,
        join: {
          from: 'mail_domains.id',
          to: 'mail_senders.domainId',
        },
      },
    };
  }

  /**
   * Defines domain registration and display queries.
   */
  static get modifiers() {
    return {
      /**
       * Limits cleanup to existing provider registrations.
       */
      connected(query: QueryBuilder<MailDomain>) {
        query.whereNotNull('resendId');
      },
      /**
       * Loads public DNS settings and their senders in creation order.
       */
      forSettings(query: QueryBuilder<MailDomain>) {
        query
          .select('id', 'name', 'status', 'records')
          .withGraphFetched('senders(forSettings)')
          .orderBy('id');
      },
    };
  }
}
