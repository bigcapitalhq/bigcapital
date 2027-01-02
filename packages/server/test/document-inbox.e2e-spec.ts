import { randomBytes, randomUUID } from 'node:crypto';
import type { Job } from 'bullmq';
import type { Knex } from 'knex';
import { Webhook } from 'standardwebhooks';
import request = require('supertest');
import { DocumentModel } from '@/modules/Attachments/models/Document.model';
import { AuthSigninService } from '@/modules/Auth/commands/AuthSignin.service';
import {
  inboxConfig,
  type InboxConfig,
} from '@/modules/DocumentInbox/DocumentInbox.config';
import { InboxProcessor } from '@/modules/DocumentInbox/Inbox.processor';
import { InboxCleanup } from '@/modules/DocumentInbox/InboxCleanup.service';
import {
  InboxJobs,
  type ReceiptJob,
} from '@/modules/DocumentInbox/InboxJobs.service';
import { InboxScanner } from '@/modules/DocumentInbox/InboxScanner.service';
import { DocumentInbox } from '@/modules/DocumentInbox/models/DocumentInbox';
import { InboxFile } from '@/modules/DocumentInbox/models/InboxFile';
import { InboxMessage } from '@/modules/DocumentInbox/models/InboxMessage';
import { MailTransporter } from '@/modules/Mail/MailTransporter.service';
import { Role } from '@/modules/Roles/models/Role.model';
import { S3StorageService } from '@/modules/S3/S3Storage.service';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';
import { getTenantDb } from './_utils/reconciliation';
import { app, orgainzationId } from './init-app-test';

const secret = 'whsec_' + randomBytes(32).toString('base64');
const path = '/document-inbox';
const webhook = '/webhooks/resend/document-inbox';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

/** Test HTTP authorization and tenant transactions with synthetic signed Resend messages. */
describe('Documents email inbox', () => {
  let db: Knex;
  let config: InboxConfig;
  let previous: InboxConfig;
  let worker: InboxProcessor;
  let owner: Awaited<ReturnType<typeof member>>;
  let colleague: typeof owner;
  let address: string;
  let verifiedCode: string;
  let dmarc: string;
  let queued: ReceiptJob[];
  let removed: ReceiptJob[];
  const bytes = new Map<string, Buffer>();
  const createdUsers: number[] = [];
  const testObjects = new Set<string>();
  const deliveries = new Map<string, ReturnType<typeof email>>();

  /** Create a separate real account with Documents permissions in the seeded tenant. */
  async function member() {
    const tenant = await TenantModel.query().findOne({
      organizationId: orgainzationId,
    });
    const role = await Role.query(db).findOne({ slug: 'admin' });
    const email = 'inbox-' + randomUUID() + '@example.org';
    const user = await SystemUser.query().insert({
      email,
      tenantId: tenant.id,
      verified: true,
      active: true,
    });
    createdUsers.push(user.id);
    const membership = await UserTenant.query().insert({
      userId: user.id,
      tenantId: tenant.id,
      role: 'member',
    });
    await TenantUser.query(db).insert({
      systemUserId: user.id,
      email,
      roleId: role.id,
      active: true,
      inviteAcceptedAt: new Date(),
    });
    const token = app.get(AuthSigninService).signToken(user);
    return {
      email,
      userId: user.id,
      membershipId: membership.id,
      headers: {
        Authorization: 'Bearer ' + token,
        'organization-id': orgainzationId,
      },
    };
  }

  /** Use a unique provider ID for each delivery regardless of its untrusted message headers. */
  function email(names = ['receipt.png'], from = owner.email, to = address) {
    const data = {
      email_id: randomUUID(),
      from,
      to: [to],
      cc: [],
      bcc: [],
      subject: 'Private receipt',
      created_at: new Date().toISOString(),
      attachments: names.map(
        /** Include a realistic inline signature and unsupported file in mixed deliveries. */
        (filename) => ({
          id: randomUUID(),
          filename,
          content_type: filename.endsWith('.png') ? 'image/png' : 'text/plain',
          content_disposition:
            filename === 'signature.png' ? 'inline' : 'attachment',
        }),
      ),
    };
    return { type: 'email.received', data };
  }

  /** Exercise raw-body verification and deliberately supply an unrelated tenant header. */
  function send(event: ReturnType<typeof email>, valid = true) {
    deliveries.set(event.data.email_id, event);
    const raw = JSON.stringify(event);
    const id = 'msg_' + randomUUID();
    const now = new Date();
    return request(app.getHttpServer())
      .post(webhook)
      .set({
        'organization-id': 'ignore-this-header',
        'Content-Type': 'application/json',
        'svix-id': id,
        'svix-timestamp': String(Math.floor(+now / 1000)),
        'svix-signature': new Webhook(secret).sign(
          id,
          now,
          valid ? raw : raw + ' ',
        ),
      })
      .send(raw);
  }

  /** Use the public HTTP route with the test account's real JWT. */
  function get(suffix = '', user = owner) {
    return request(app.getHttpServer())
      .get(path + suffix)
      .set(user.headers);
  }

  /** Submit a mutation using the same snake-case wire format as the client. */
  function post(suffix: string, body = {}, user = owner) {
    return request(app.getHttpServer())
      .post(path + suffix)
      .set(user.headers)
      .send(body);
  }

  /** Change settings without specifying a target user. */
  function settings(action: string) {
    return request(app.getHttpServer())
      .patch(path + '/settings')
      .set(owner.headers)
      .send({ action });
  }

  /** Submit the editable part of the current member's inbox address. */
  function rename(prefix: string, user = owner) {
    return request(app.getHttpServer())
      .patch(path + '/address')
      .set(user.headers)
      .send({ prefix });
  }

  /** Run the real worker synchronously so races with review requests are deterministic. */
  function run(
    data: ReceiptJob = queued.at(-1),
    name = 'process',
    attempts = 1,
  ) {
    expect(data).toBeDefined();
    return worker.process({
      name,
      data,
      attemptsMade: 0,
      opts: { attempts },
    } as Job<ReceiptJob>);
  }

  /** Route all external storage, mail, scan and CDN interactions to isolated test doubles. */
  beforeAll(async () => {
    db = await getTenantDb();
    config = app.get(inboxConfig.KEY);
    previous = { ...config };
    Object.assign(config, {
      enabled: true,
      configured: true,
      allowAutomatic: true,
      apiKey: 'test-key',
      domain: 'receive.example.org',
      secret,
    });
    owner = await member();
    colleague = await member();
    worker = app.get(InboxProcessor);
    jest.spyOn(app.get(InboxJobs), 'process').mockImplementation(
      /** Capture the database-only job payload for direct execution. */
      async (job) => {
        queued.push(job);
      },
    );
    jest.spyOn(app.get(InboxJobs), 'cleanup').mockImplementation(
      /** Control deletion relative to simultaneous filing operations. */
      async (job) => {
        removed.push(job);
      },
    );
    jest.spyOn(MailTransporter.prototype, 'send').mockImplementation(
      /** Retrieve the challenge exclusively from the outgoing test message. */
      async (mail) => {
        expect(mail.to).toBe(owner.email);
        verifiedCode = String(mail.data.code);
        expect(mail.html).toContain(verifiedCode);
      },
    );
    jest.spyOn(S3StorageService.prototype, 'uploadObject').mockImplementation(
      /** Keep a private object store to observe moves and deletion. */
      async ({ key, body }) => {
        testObjects.add(key);
        bytes.set(key, Buffer.from(body as Buffer));
      },
    );
    jest.spyOn(S3StorageService.prototype, 'deleteObject').mockImplementation(
      /** Simulate idempotent S3 deletion. */
      async (key) => {
        bytes.delete(key);
      },
    );
    jest
      .spyOn(S3StorageService.prototype, 'getObjectBuffer')
      .mockImplementation(
        /** Serve a private preview only for a previously scanned object. */
        async (key) => bytes.get(key),
      );
    jest.spyOn(app.get(InboxScanner), 'inspect').mockResolvedValue(null);
    jest.spyOn(global, 'fetch').mockImplementation(
      /** Serve attachment listings, downloads and DMARC without contacting a real provider. */
      async (input, init) => {
        const url = new URL(String(input));
        if (url.origin === 'https://cdn.resend.app') {
          expect(init.headers).toBeUndefined();
          return new Response(new Uint8Array(png));
        }
        expect(url.origin).toBe('https://api.resend.com');
        const id = url.pathname.split('/')[3];
        const { data } = deliveries.get(id);
        if (url.pathname.endsWith('/attachments'))
          return Response.json({
            data: data.attachments.map(
              /** Resolve the same attachment IDs as the signed notification. */
              (file) => ({
                ...file,
                size: png.length,
                download_url: 'https://cdn.resend.app/' + file.id,
              }),
            ),
          });
        return Response.json({ ...data, id, authentication: { dmarc } });
      },
    );
  });

  /** Start every scenario in review mode with a new personal address. */
  beforeEach(async () => {
    queued = [];
    removed = [];
    dmarc = 'pass';
    verifiedCode = '';
    await post('/address').expect(204);
    address = (await get().expect(200)).body.address;
    expect(address).toMatch(/^docs-[a-f0-9]{32}@receive\.example\.org$/);
  });

  /** Remove only receipts, uploaded metadata and routes owned by the temporary accounts. */
  afterEach(async () => {
    if (!owner || !colleague) return;
    const routes = await DocumentInbox.query().whereIn('membershipId', [
      owner.membershipId,
      colleague.membershipId,
    ]);
    for (const route of routes) {
      await InboxMessage.query(db).where({ inboxId: route.id }).delete();
      await DocumentInbox.query().deleteById(route.id);
    }
    if (testObjects.size)
      await DocumentModel.query(db)
        .whereIn('key', [...testObjects])
        .delete();
    bytes.clear();
    deliveries.clear();
    testObjects.clear();
    jest.clearAllMocks();
  });

  /** Restore application providers and remove test-only memberships. */
  afterAll(async () => {
    jest.restoreAllMocks();
    if (config) Object.assign(config, previous);
    if (db && createdUsers.length) {
      await TenantUser.query(db).whereIn('systemUserId', createdUsers).delete();
      await SystemUser.query().whereIn('id', createdUsers).delete();
    }
  });

  /** Reject signed-body tampering and ignore multi-recipient, disabled and old routes. */
  it('requires a valid signature and a single active destination', async () => {
    await send(email(), false).expect(401);
    const ambiguous = email();
    ambiguous.data.to.push('elsewhere@example.org');
    await send(ambiguous).expect(200);
    await settings('disable').expect(204);
    await send(email()).expect(200);
    await settings('rotate').expect(204);
    await settings('enable').expect(204);
    await send(email()).expect(200);
    expect((await get()).body.address).not.toBe(address);
    expect((await get('/messages')).body.total).toBe(0);
    expect(queued).toEqual([]);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  /** Keep identical prefixes private to each owner and route only the complete current address. */
  it('renames a prefix without replacing the random suffix or existing receipts', async () => {
    await send(email([])).expect(200);
    await post('/address', {}, colleague).expect(204);
    const other = (await get('', colleague)).body.address;
    await rename('NY-Invoices').expect(204);
    await rename('ny-invoices', colleague).expect(204);
    const renamed = address.replace(/^docs-/, 'ny-invoices-');
    expect((await get()).body.address).toBe(renamed);
    expect((await get('', colleague)).body.address).toBe(
      other.replace(/^docs-/, 'ny-invoices-'),
    );
    await send(email()).expect(200);
    expect(queued).toHaveLength(0);
    await send(email(['bill.png'], owner.email, renamed)).expect(200);
    expect(queued).toHaveLength(1);
    expect((await get('/messages')).body.total).toBe(2);
    expect((await get('/messages', colleague)).body.total).toBe(0);

    await settings('rotate').expect(204);
    const rotated = (await get()).body.address;
    expect(rotated).toMatch(/^ny-invoices-[a-f0-9]{32}@receive\.example\.org$/);
    expect(rotated).not.toBe(renamed);
    await send(email(['bill.png'], owner.email, renamed)).expect(200);
    expect(queued).toHaveLength(1);
  });

  /** Reject attempts to change a suffix or domain and leave disabled addresses untouched. */
  it('limits edits to valid prefixes on an enabled inbox', async () => {
    for (const invalid of ['', 'a@other.org', '-bad', 'a..b', 'x'.repeat(32)]) {
      await rename(invalid).expect(400);
    }
    await request(app.getHttpServer())
      .patch(path + '/address')
      .set(owner.headers)
      .send({ prefix: 'other', suffix: 'a'.repeat(32), domain: 'other.org' })
      .expect(400);
    expect((await get()).body.address).toBe(address);
    await rename('x'.repeat(31)).expect(204);
    const longest = address.replace(/^docs-/, 'x'.repeat(31) + '-');
    expect((await get()).body.address).toBe(longest);
    await settings('disable').expect(204);
    await rename('disabled').expect(409);
    expect((await get()).body.address).toBe(longest);
  });

  /** Keep metadata and private bytes out of shared documents and another member's inbox. */
  it('reviews mixed files privately and files once on concurrent requests', async () => {
    const event = email(
      ['invoice.png', 'receipt.png', 'signature.png', 'notes.txt'],
      'vendor@example.org',
    );
    await send(event).expect(200);
    await send(event).expect(200);
    expect(queued[0]).toEqual({
      organizationId: orgainzationId,
      inboxId: expect.any(Number),
      messageId: expect.any(Number),
    });
    await run();
    await run();
    await send(event).expect(200);
    const result = await get('/messages').expect(200);
    expect(result.body.total).toBe(1);
    const [first, second, blocked] = result.body.messages[0].files;
    expect(result.body.messages[0].files).toHaveLength(3);
    expect(first).toMatchObject({
      file_name: 'invoice.png',
      status: 'pending',
      size: png.length,
    });
    expect(first).not.toHaveProperty('file_key');
    expect(second.reason).toBe('duplicate');
    expect(blocked).toMatchObject({ status: 'blocked', reason: 'unsupported' });
    expect((await get()).body.pending_count).toBe(2);
    const preview = '/files/' + first.id + '/preview';
    const file = await get(preview).expect(200);
    expect(file.body).toEqual(png);
    expect(file.headers['cache-control']).toContain('no-store');
    await post('/address', {}, colleague).expect(204);
    expect((await get('', colleague)).body.pending_count).toBe(0);
    await get(preview, colleague).expect(404);
    expect(
      (await post('/submit', { file_ids: [first.id] }, colleague)).body,
    ).toEqual([{ file_id: first.id, success: false }]);
    expect(
      await DocumentModel.query(db)
        .whereIn('key', [...testObjects])
        .resultSize(),
    ).toBe(0);
    const selection = { file_ids: [first.id, blocked.id] };
    const [a, b] = await Promise.all([
      post('/submit', selection).expect(200),
      post('/submit', selection).expect(200),
    ]);
    expect(a.body).toEqual(b.body);
    expect(a.body[0].success).toBe(true);
    expect(a.body[1].success).toBe(false);
    expect(
      await DocumentModel.query(db)
        .whereIn('key', [...testObjects])
        .resultSize(),
    ).toBe(1);
    await get(preview).expect(404);
    const discard = await post('/discard', {
      file_ids: [first.id, second.id],
    }).expect(200);
    expect(discard.body).toEqual([
      { file_id: first.id, success: false },
      { file_id: second.id, success: true },
    ]);
    await run(removed[0], 'cleanup');
    const saved = await DocumentModel.query(db).findById(a.body[0].document_id);
    expect(bytes.size).toBe(1);
    expect(bytes.get(saved.key)).toEqual(png);
    expect((await get()).body.pending_count).toBe(0);
    expect(
      (await get('/messages')).body.messages[0].files[0].document_key,
    ).toBe(saved.key);
  });

  /** Use an account-bound single-use code and require an authenticated exact sender for every file. */
  it('auto-files confirmed mail only and holds a duplicate for review', async () => {
    await post('/verification').expect(204);
    expect(verifiedCode).toMatch(/^\d{6}$/);
    await post('/verify', { code: verifiedCode }).expect(204);
    await post('/verify', { code: verifiedCode }).expect(400);
    expect((await get()).body.automatic).toBe(true);
    await send(email()).expect(200);
    await run();
    const saved = (await get('/messages')).body.messages[0].files[0];
    expect(saved).toMatchObject({
      status: 'filed',
      automatic: true,
      document_key: expect.any(String),
    });
    await send(email()).expect(200);
    await run();
    expect((await get('/messages')).body.messages[0].files[0]).toMatchObject({
      status: 'pending',
      reason: 'duplicate',
    });
    expect((await get()).body.pending_count).toBe(1);
    expect(
      await DocumentModel.query(db)
        .whereIn('key', [...testObjects])
        .resultSize(),
    ).toBe(1);
  });

  /** Domain authentication failure and opting out during processing both force review. */
  it('does not automatically file unverified or previously queued mail after opting out', async () => {
    await post('/verification').expect(204);
    await post('/verify', { code: verifiedCode }).expect(204);
    dmarc = 'fail';
    await send(email()).expect(200);
    await run();
    expect((await get('/messages')).body.messages[0].files[0]).toMatchObject({
      status: 'pending',
      reason: 'unverified',
    });
    dmarc = 'pass';
    await send(email()).expect(200);
    await settings('manual').expect(204);
    await run();
    expect((await get()).body.pending_count).toBe(2);
    expect(
      await DocumentModel.query(db)
        .whereIn('key', [...testObjects])
        .resultSize(),
    ).toBe(0);
  });

  /** Reject invalid or duplicate IDs and keep acceptance independent of unknown sender input. */
  it('validates selections and keeps disabled intake private and reviewable', async () => {
    await post('/submit', { file_ids: [] }).expect(400);
    await post('/submit', { file_ids: [1, 1] }).expect(400);
    await post('/discard', { file_ids: [0] }).expect(400);
    await send(email([])).expect(200);
    expect((await get('/messages')).body.messages[0].files).toEqual([]);
    await send(email()).expect(200);
    await run();
    config.enabled = false;
    try {
      const status = await get().expect(200);
      expect(status.body).toMatchObject({
        available: true,
        receiving: false,
        pending_count: 1,
      });
      await post('/address', {}, colleague).expect(503);
      await send(email()).expect(200);
      expect((await get('/messages')).body.total).toBe(2);
    } finally {
      config.enabled = true;
    }
  });

  /** A message submitted by another sender must remain private even after a successful opt-in. */
  it('applies the preference to future mail only and excludes other senders', async () => {
    const early = email();
    early.data.created_at = new Date(Date.now() - 60000).toISOString();
    await post('/verification').expect(204);
    await post('/verify', { code: verifiedCode }).expect(204);
    await send(email(['vendor.png'], 'supplier@example.org')).expect(200);
    await run();
    expect((await get('/messages')).body.messages[0].files[0]).toMatchObject({
      status: 'pending',
      reason: 'other_sender',
    });
    await send(early).expect(200);
    const message = await InboxMessage.query(db).findById(
      queued.at(-1).messageId,
    );
    expect(Boolean(message.automatic)).toBe(false);
    await run();
    expect((await get()).body.pending_count).toBe(2);
  });

  /** Requeue interrupted receipts, retry failed object deletion and preserve privacy on expiry. */
  it('recovers interrupted processing and retries private object cleanup', async () => {
    await send(email()).expect(200);
    const job = queued.pop();
    await InboxFile.query(db)
      .where({ messageId: job.messageId })
      .patch({ updatedAt: new Date(Date.now() - 3600000) });
    const maintenance = app.get(InboxCleanup);
    await maintenance.maintain(orgainzationId);
    expect(queued).toContainEqual(job);
    await run(job);
    const file = await InboxFile.query(db).findOne({
      messageId: job.messageId,
    });
    expect(bytes.has(file.fileKey)).toBe(true);
    await post('/discard', { file_ids: [file.id] }).expect(200);
    jest
      .mocked(S3StorageService.prototype.deleteObject)
      .mockRejectedValueOnce(new Error('Storage offline'));
    await expect(run(removed[0], 'cleanup')).rejects.toThrow(
      'Document inbox job failed',
    );
    await get('/files/' + file.id + '/preview').expect(404);
    expect(bytes.has(file.fileKey)).toBe(true);
    await maintenance.maintain(orgainzationId);
    expect(bytes.has(file.fileKey)).toBe(false);
    await send(email()).expect(200);
    await run();
    await InboxMessage.query(db)
      .findById(queued.at(-1).messageId)
      .patch({ expiresAt: new Date(0) });
    expect((await get()).body.pending_count).toBe(0);
    await maintenance.maintain(orgainzationId);
    expect(bytes.size).toBe(0);
  });

  /** The owner's snapshot may predate the first delivery to a new colleague. */
  it('preserves inboxes that receive their first file during maintenance', async () => {
    await send(email()).expect(200);
    await post('/address', {}, colleague).expect(204);
    const destination = (await get('', colleague)).body.address;
    await send(email(['new.png'], colleague.email, destination)).expect(200);
    await run();
    const snapshot = InboxMessage.query(db).where({
      inboxId: queued[0].inboxId,
    });
    const query = jest
      .spyOn(InboxMessage, 'query')
      .mockReturnValueOnce(snapshot);
    try {
      await app.get(InboxCleanup).maintain(orgainzationId);
    } finally {
      query.mockRestore();
    }
    expect((await get('', colleague)).body.pending_count).toBe(1);
    expect(bytes.size).toBe(1);
  });

  /** A worker must never retrieve mail for a deleted workspace membership. */
  it('revokes the route on membership deletion and collects orphan receipts', async () => {
    const temporary = await member();
    await post('/address', {}, temporary).expect(204);
    const destination = (await get('', temporary)).body.address;
    await send(email(['private.png'], temporary.email, destination)).expect(
      200,
    );
    const job = queued[0];
    try {
      await UserTenant.query().deleteById(temporary.membershipId);
      await run(job);
      expect(global.fetch).not.toHaveBeenCalled();
      await send(email(['another.png'], temporary.email, destination)).expect(
        200,
      );
      expect(queued).toHaveLength(1);
      await app.get(InboxCleanup).maintain(orgainzationId);
      expect(
        await InboxMessage.query(db).findById(job.messageId),
      ).toBeUndefined();
    } finally {
      await InboxMessage.query(db).deleteById(job.messageId);
    }
  });

  /** Concurrent discard and filing must produce one terminal state and one owner of the bytes. */
  it('keeps exactly the correct object when submit and discard race', async () => {
    await send(email()).expect(200);
    await run();
    const file = await InboxFile.query(db).findOne({
      messageId: queued[0].messageId,
    });
    const selection = { file_ids: [file.id] };
    const [filed, discarded] = await Promise.all([
      post('/submit', selection).expect(200),
      post('/discard', selection).expect(200),
    ]);
    expect(filed.body[0].success).not.toBe(discarded.body[0].success);
    await run(queued[0], 'cleanup');
    const current = await InboxFile.query(db).findById(file.id);
    expect(current.fileKey).toBeNull();
    expect(bytes.has(file.fileKey)).toBe(current.status === 'filed');
    expect(
      Boolean(await DocumentModel.query(db).findOne({ key: file.fileKey })),
    ).toBe(current.status === 'filed');
  });

  /** A transient scan failure must never expose bytes until the owner retries successfully. */
  it('isolates failed siblings and recovers after retry', async () => {
    jest
      .mocked(app.get(InboxScanner).inspect)
      .mockRejectedValueOnce(new Error('Unavailable'));
    await send(email(['a.png', 'b.png'])).expect(200);
    await run();
    const [a, b] = (await get('/messages')).body.messages[0].files;
    expect(a.status).toBe('failed');
    expect(b.status).toBe('pending');
    await get('/files/' + a.id + '/preview').expect(404);
    await post('/files/' + a.id + '/retry').expect(204);
    await run();
    expect((await get()).body.pending_count).toBe(2);
    expect(bytes.size).toBe(2);
  });

  /** Revoke processing on loss of tenant permissions and enforce expiry independently of scheduled cleanup. */
  it('rechecks access in workers and preserves submitted documents on expiry', async () => {
    await send(email()).expect(200);
    const user = TenantUser.query(db).where({ systemUserId: owner.userId });
    await user.clone().patch({ active: false });
    try {
      await get().expect(403);
      await run();
      expect(global.fetch).not.toHaveBeenCalled();
    } finally {
      await user.clone().patch({ active: true });
    }
    const job = queued[0];
    const failed = await InboxFile.query(db).findOne({
      messageId: job.messageId,
    });
    expect(failed.status).toBe('failed');
    await post('/files/' + failed.id + '/retry').expect(204);
    await run();
    await post('/submit', { file_ids: [failed.id] }).expect(200);
    await InboxMessage.query(db)
      .findById(job.messageId)
      .patch({ expiresAt: new Date(0) });
    await run();
    expect((await get('/messages')).body.total).toBe(0);
    expect(bytes.size).toBe(1);
    expect(
      await DocumentModel.query(db)
        .whereIn('key', [...testObjects])
        .resultSize(),
    ).toBe(1);
  });
});
