import { parseInboxAlias } from '@bigcapital/utils';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Webhook } from 'standardwebhooks';
import { z } from 'zod';
import {
  inboxConfig,
  MAX_BYTES,
  MAX_FILES,
  RETENTION_MS,
  type InboxConfig,
} from './DocumentInbox.config';

const recipients = z.object({
  to: z.array(z.string()).length(1),
  cc: z.array(z.string()).max(0).default([]),
  bcc: z.array(z.string()).max(0).default([]),
  received_for: z.array(z.string()).optional(),
});
const received = z.object({
  type: z.literal('email.received'),
  data: recipients.extend({
    email_id: z.string().uuid(),
    created_at: z.string().datetime({ offset: true }),
    from: z.string(),
    subject: z.string().nullish(),
    attachments: z
      .array(
        z.object({
          id: z.string().uuid(),
          filename: z.string().nullish(),
          content_type: z.string().nullish(),
          content_disposition: z.string().nullish(),
          content_id: z.string().nullish(),
        }),
      )
      .default([]),
  }),
});
const senderCheck = recipients.extend({
  id: z.string().uuid(),
  from: z.string(),
  authentication: z.object({ dmarc: z.literal('pass') }),
});
const attachment = z.object({
  id: z.string().uuid(),
  size: z.number().int().nonnegative(),
  download_url: z.string().url(),
  expires_at: z.string().optional(),
});
const listing = z.object({ data: z.array(z.unknown()) });
export type Download = z.infer<typeof attachment>;

export interface InboxDelivery {
  alias: string;
  emailId: string;
  sender: string;
  subject: string;
  receivedAt: Date;
  expiresAt: Date;
  omittedCount: number;
  files: { attachmentId: string; fileName: string; mimeType: string }[];
}

/** Keep display metadata single-line and safe for older tenant database character sets. */
function displayText(value: string, limit = 255): string {
  return value
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\u{10000}-\u{10ffff}]/gu, ' ')
    .trim()
    .slice(0, limit);
}

/** Drop directory components and avoid interpreting an emailed name as a file path. */
function attachmentName(name: string): string {
  const leaf = displayText(name.split(/[\\/]/).pop() || '')
    .replace(/^\.+/, '')
    .trim();
  return leaf || 'Attachment';
}

@Injectable()
export class ResendReceiving {
  /** Read receiving credentials only on the server. */
  constructor(@Inject(inboxConfig.KEY) private readonly config: InboxConfig) {}

  /** Authenticate the exact bytes and timestamp before trusting any provider fields. */
  verify(
    raw: Buffer | undefined,
    id: string,
    timestamp: string,
    signature: string,
  ): InboxDelivery | undefined {
    if (!this.config.enabled) return;
    let event: unknown;
    try {
      if (!raw || !id) throw new Error('Missing webhook body or ID.');
      event = new Webhook(this.config.secret).verify(raw, {
        'webhook-id': id,
        'webhook-timestamp': timestamp,
        'webhook-signature': signature,
      });
    } catch {
      throw new UnauthorizedException('Invalid webhook signature.');
    }
    const parsed = received.safeParse(event);
    if (!parsed.success) return;
    const data = parsed.data.data;
    const alias = this.directRecipient(data);
    const receivedAt = new Date(data.created_at);
    const expiresAt = new Date(receivedAt.getTime() + RETENTION_MS);
    if (
      !alias ||
      !Number.isFinite(+receivedAt) ||
      +expiresAt <= Date.now() ||
      +receivedAt > Date.now() + 300000
    )
      return;
    const files: InboxDelivery['files'] = [];
    const seen = new Set<string>();
    for (const part of data.attachments) {
      const disposition = part.content_disposition?.toLowerCase();
      if (
        seen.has(part.id) ||
        disposition === 'inline' ||
        (!disposition && part.content_id)
      )
        continue;
      seen.add(part.id);
      if (files.length < MAX_FILES)
        files.push({
          attachmentId: part.id,
          fileName: attachmentName(part.filename || ''),
          mimeType: displayText(
            part.content_type?.split(';')[0] || '',
            100,
          ).toLowerCase(),
        });
    }
    return {
      alias,
      emailId: data.email_id,
      sender: displayText(data.from).toLowerCase(),
      subject: displayText(data.subject || ''),
      receivedAt,
      expiresAt,
      files,
      omittedCount: seen.size - files.length,
    };
  }

  /** Require one direct To address and reject a conflicting receiving-domain hint from the headers. */
  private directRecipient(
    data: z.infer<typeof recipients>,
  ): string | undefined {
    const address = data.to[0].trim().toLowerCase();
    const [alias, domain] = address.split('@');
    if (
      !parseInboxAlias(alias) ||
      domain !== this.config.domain ||
      address !== alias + '@' + domain
    )
      return;
    for (const hint of data.received_for || []) {
      const recipient = hint.trim().toLowerCase();
      if (recipient.endsWith('@' + domain) && recipient !== address) return;
    }
    return alias;
  }

  /** Only a matching provider record with successful domain authentication can allow automatic filing. */
  async authenticated(
    emailId: string,
    alias: string,
    email: string,
  ): Promise<boolean> {
    try {
      const result = senderCheck.parse(
        await this.request(emailId + '?html_format=cid'),
      );
      return (
        result.id === emailId &&
        result.from.trim().toLowerCase() === email &&
        this.directRecipient(result) === alias
      );
    } catch {
      return false;
    }
  }

  /** Refresh expiring download links for each processing attempt without persisting any URL. */
  async attachments(emailId: string): Promise<Map<string, Download>> {
    const response = listing.parse(
      await this.request(emailId + '/attachments'),
    );
    const links = new Map<string, Download>();
    for (const item of response.data) {
      const parsed = attachment.safeParse(item);
      if (parsed.success) links.set(parsed.data.id, parsed.data);
    }
    return links;
  }

  /** Fetch one part independently when a listing is incomplete or contains a malformed sibling. */
  async attachment(emailId: string, attachmentId: string): Promise<Download> {
    const item = attachment.parse(
      await this.request(emailId + '/attachments/' + attachmentId),
    );
    if (item.id !== attachmentId) throw new Error('Attachment mismatch.');
    return item;
  }

  /** Keep the bearer token on Resend's API origin and reject redirects. */
  private async request(path: string): Promise<unknown> {
    const response = await fetch(
      'https://api.resend.com/emails/receiving/' + path,
      {
        headers: { Authorization: 'Bearer ' + this.config.apiKey },
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      },
    );
    // A sender can include a long body even when we only need Resend's authentication verdict.
    const bytes = await this.readBounded(response, 2 * 1024 ** 2);
    return JSON.parse(bytes.toString('utf8'));
  }

  /** Never forward the API credential to a signed attachment URL. */
  async download(item: Download): Promise<Buffer> {
    const url = new URL(item.download_url);
    if (
      url.origin !== 'https://cdn.resend.app' ||
      url.username ||
      url.password ||
      item.size > MAX_BYTES ||
      (item.expires_at && Date.parse(item.expires_at) <= Date.now())
    ) {
      throw new Error('Invalid or expired download.');
    }
    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    const bytes = await this.readBounded(response, item.size);
    if (bytes.length !== item.size) throw new Error('Incomplete attachment.');
    return bytes;
  }

  /** Limit streamed bytes even when a CDN omits Content-Length or serves compressed data. */
  private async readBounded(
    response: Response,
    limit: number,
  ): Promise<Buffer> {
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error('Receiving API unavailable.');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > limit) throw new Error('Response too large.');
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    return Buffer.concat(chunks, length);
  }
}
