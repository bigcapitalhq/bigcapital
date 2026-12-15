import type { Knex } from 'knex';
import type { MailSenderRow } from '../MailSenders.types';

type VerifiedMailSender = Pick<
  MailSenderRow,
  'id' | 'name' | 'email' | 'isPrimary' | 'domainId'
> & {
  resendId: string;
  domainName: string;
};

const verifiedSenderColumns = [
  's.id',
  's.name',
  's.email',
  's.isPrimary',
  's.domainId',
  'd.resendId',
  'd.name as domainName',
];

/** Centralizes the address and domain checks used by selection and delivery. */
export function verifiedMailSenders(
  db: Knex,
): Knex.QueryBuilder<MailSenderRow, VerifiedMailSender[]> {
  return db<MailSenderRow>('mail_senders as s')
    .join('mail_domains as d', 'd.id', 's.domainId')
    .where({ 's.verified': true, 'd.status': 'verified' })
    .whereNotNull('d.resendId')
    .select<VerifiedMailSender[]>(verifiedSenderColumns);
}
