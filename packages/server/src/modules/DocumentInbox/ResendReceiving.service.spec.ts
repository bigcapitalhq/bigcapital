import { randomBytes, randomUUID } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { Webhook } from 'standardwebhooks';
import { MAX_BYTES, RETENTION_MS } from './DocumentInbox.config';
import { ResendReceiving } from './ResendReceiving.service';

const secret = 'whsec_' + randomBytes(32).toString('base64');
const config = {
  secret,
  enabled: true,
  configured: true,
  allowAutomatic: true,
  apiKey: 'test-key',
  domain: 'inbox.example.com',
  scannerHost: '127.0.0.1',
  scannerPort: 3310,
};
const alias = 'docs-' + randomBytes(16).toString('hex');
const to = alias + '@' + config.domain;
const service = new ResendReceiving(config);

/** Sign the exact UTF-8 bytes with the same algorithm as Resend's Svix webhook. */
function signed(
  overrides: Record<string, unknown> = {},
  timestamp = new Date(),
) {
  const body = Buffer.from(
    JSON.stringify({
      type: 'email.received',
      data: {
        email_id: randomUUID(),
        created_at: new Date().toISOString(),
        from: 'a@example.com',
        to: [to],
        cc: [],
        bcc: [],
        subject: '  Private\nrésumé  ',
        attachments: [],
        ...overrides,
      },
    }),
  );
  const id = 'msg_' + randomUUID();
  const signature = new Webhook(secret).sign(id, timestamp, body);
  return service.verify(
    body,
    id,
    String(Math.floor(+timestamp / 1000)),
    signature,
  );
}

/** Cover routing, byte limits and the boundary between Resend metadata and untrusted email content. */
describe('Resend receiving', () => {
  /** Restore native fetch after testing each network failure. */
  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Refuse stale webhook signatures and provider replays outside local retention. */
  it('checks both the signing time and the original delivery time', () => {
    expect(
      /** Sign a payload outside the accepted timestamp window. */
      () => signed({}, new Date(Date.now() - 600000)),
    ).toThrow(UnauthorizedException);
    expect(
      signed({
        created_at: new Date(Date.now() - RETENTION_MS - 1000).toISOString(),
      }),
    ).toBeUndefined();
    expect(signed({ created_at: 'invalid' })).toBeUndefined();
    expect(signed({ email_id: '../attachments' })).toBeUndefined();
    expect(signed({ to: [to.toUpperCase()] })).toMatchObject({
      alias,
      subject: 'Private résumé',
    });
  });

  /** Never infer the destination from Bcc, a display name or received_for headers. */
  it('requires an exact and unambiguous address', () => {
    for (const recipient of [
      { to: [], received_for: [to] },
      { to: ['person@example.org'], received_for: [to] },
      { to: [to, 'other@example.org'] },
      { cc: [to] },
      { bcc: [to] },
      { to: ['Name <' + to + '>'] },
      { to: [to + '.other'] },
      { to: [to + '@other.org'] },
      { received_for: ['other@' + config.domain] },
    ])
      expect(signed(recipient)).toBeUndefined();
  });

  /** Only keep unique non-inline attachment metadata, bounded by the file count. */
  it('normalizes names, deduplicates attachments and never retains email content', () => {
    const part = {
      id: randomUUID(),
      filename: '../../folder\\test.png',
      content_type: 'image/png; name="test.png"',
      content_disposition: 'attachment',
    };
    const attachments = [
      part,
      part,
      { ...part, id: randomUUID(), content_disposition: 'inline' },
    ];
    for (let i = 0; i < 10; i++)
      attachments.push({ ...part, id: randomUUID() });
    const result = signed({
      attachments,
      text: 'private body',
      html: '<script>private</script>',
    });
    expect(result.files).toHaveLength(10);
    expect(result.omittedCount).toBe(1);
    expect(result.files[0]).toEqual({
      fileName: 'test.png',
      mimeType: 'image/png',
      attachmentId: part.id,
    });
    expect(result).not.toHaveProperty('text');
    expect(result).not.toHaveProperty('html');
  });

  /** Enforce the origin, expiry and streamed size even if the CDN returns misleading headers. */
  it('refuses unsafe or stale URLs and rejects a stream longer than its declared size', async () => {
    const item = {
      id: randomUUID(),
      download_url: 'https://cdn.resend.app/file',
      size: 3,
    };
    const stub = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('12345'));
    for (const download_url of [
      'http://cdn.resend.app/file',
      'https://cdn.resend.app.other.net/x',
      'https://cdn.resend.app@localhost/',
      'https://example.org/file',
    ]) {
      await expect(
        service.download({ ...item, download_url }),
      ).rejects.toThrow();
    }
    await expect(
      service.download({ ...item, expires_at: new Date(0).toISOString() }),
    ).rejects.toThrow();
    await expect(
      service.download({ ...item, size: MAX_BYTES + 1 }),
    ).rejects.toThrow();
    expect(stub).not.toHaveBeenCalled();
    await expect(service.download(item)).rejects.toThrow('too large');
    expect(stub).toHaveBeenCalledWith(
      new URL(item.download_url),
      expect.objectContaining({ redirect: 'error' }),
    );
  });

  /** Never promote a forged sender or a message when authentication is missing or incomplete. */
  it('requires both domain authentication and an exact sender and destination', async () => {
    const id = randomUUID();
    const sender = 'verified@example.org';
    const message = {
      id,
      from: sender,
      to: [to],
      authentication: { dmarc: 'pass' },
    };
    const stub = jest.spyOn(global, 'fetch');
    for (const mismatch of [
      { from: 'other@example.org' },
      { id: randomUUID() },
      { authentication: null },
      { authentication: { dmarc: 'fail' } },
      { to: ['other@example.org'] },
    ]) {
      stub.mockResolvedValueOnce(Response.json({ ...message, ...mismatch }));
      expect(await service.authenticated(id, alias, sender)).toBe(false);
    }
    stub.mockRejectedValueOnce(new Error('Throttled'));
    expect(await service.authenticated(id, alias, sender)).toBe(false);
    stub.mockResolvedValueOnce(Response.json(message));
    expect(await service.authenticated(id, alias, sender)).toBe(true);
  });
});
