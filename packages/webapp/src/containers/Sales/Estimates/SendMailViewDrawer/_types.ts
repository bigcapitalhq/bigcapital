import type { components } from '@bigcapital/sdk-ts';

export type MailAddress = components['schemas']['AddressItemDto'];

export type SendMailViewFormValues = {
  from: Array<string>;
  to: Array<string>;
  cc: Array<string>;
  bcc: Array<string>;
  subject: string;
  message: string;
};
