import { registerAs, type ConfigType } from '@nestjs/config';
import { isFQDN } from 'class-validator';

export const MAX_FILES = 10;
export const MAX_BYTES = 25 * 1024 ** 2;
export const RETENTION_MS = 30 * 86400000;
export const INBOX_QUEUE = 'document-inbox';

/** Require a dedicated receiving domain, private storage and a scanner before advertising intake. */
function readInboxConfig() {
  const domain = process.env.DOCUMENT_INBOX_DOMAIN?.trim().toLowerCase() || '';
  const apiKey =
    process.env.DOCUMENT_INBOX_RESEND_API_KEY?.trim() ||
    process.env.RESEND_API_KEY?.trim();
  const secret = process.env.DOCUMENT_INBOX_WEBHOOK_SECRET?.trim();
  const scannerHost = process.env.DOCUMENT_INBOX_CLAMAV_HOST?.trim();
  const scannerPort = Number(process.env.DOCUMENT_INBOX_CLAMAV_PORT || 3310);
  const configured = Boolean(
    isFQDN(domain) &&
      domain.length <= 216 &&
      apiKey &&
      secret?.startsWith('whsec_') &&
      Buffer.from(secret.slice(6), 'base64').length >= 16 &&
      scannerHost &&
      Number.isInteger(scannerPort) &&
      scannerPort > 0 &&
      scannerPort <= 65535 &&
      process.env.S3_BUCKET,
  );
  const enabled = configured && process.env.DOCUMENT_INBOX_ENABLED === 'true';
  return {
    domain,
    apiKey,
    secret,
    scannerHost,
    scannerPort,
    configured,
    enabled,
    allowAutomatic:
      enabled && process.env.DOCUMENT_INBOX_AUTO_FILE_ENABLED === 'true',
  };
}
export const inboxConfig = registerAs('documentInbox', readInboxConfig);
export type InboxConfig = ConfigType<typeof inboxConfig>;
