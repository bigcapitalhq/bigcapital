import type { MailDnsRecordDto } from './MailSenders.dto';

export interface MailDomainRow {
  id: number;
  name: string;
  status: string;
  resendId: string | null;
  records: string | MailDnsRecordDto[] | null;
}

export interface MailSenderRow {
  id: number;
  domainId: number;
  name: string;
  email: string;
  verified: boolean;
  isPrimary: boolean | null;
  codeHash: string | null;
  codeSentAt: Date | null;
  codeAttempts: number;
}
