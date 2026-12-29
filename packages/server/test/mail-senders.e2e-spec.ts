import { randomUUID } from 'node:crypto';
import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import knex, { type Knex } from 'knex';
import { knexSnakeCaseMappers } from 'objection';
import request = require('supertest');
import { ENV_FILE_PATHS } from '@/common/config/env';
import tenantDatabase from '@/common/config/tenant-database';
import { SerializeInterceptor } from '@/common/interceptors/serialize.interceptor';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import {
  up,
  down,
} from '@/database/tenant/migrations/20261214120000_create_mail_senders';
import type { Mail } from '@/modules/Mail/Mail';
import { MailTransporter } from '@/modules/Mail/MailTransporter.service';
import { MailSendersModule } from '@/modules/MailSenders/MailSenders.module';
import { MailSendersService } from '@/modules/MailSenders/MailSenders.service';
import { ResendDomains } from '@/modules/MailSenders/ResendDomains.service';
import { MailDomain } from '@/modules/MailSenders/models/MailDomain';
import { MailSender } from '@/modules/MailSenders/models/MailSender';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';

const address = { name: 'Billing', email: 'billing@example.com' };
const domain = {
  id: 'private-provider-id',
  name: 'example.com',
  status: 'not_started',
  records: [
    {
      record: 'SPF',
      name: 'send',
      value: 'feedback.example.com',
      type: 'MX',
      priority: 10,
      ttl: 'Auto',
      status: 'pending',
    },
  ],
};

/** Exercises real Nest validation, permissions and two isolated MariaDB tenants with no network mail. */
describe('Organization mail senders', () => {
  let app: INestApplication;
  let admin: Knex;
  let service: MailSendersService;
  let current: Knex;
  let canEdit = true;
  const tenants = new Map<string, Knex>();
  const mailer = { send: jest.fn() };
  const provider = jest.fn();

  /**
   * Bind domain operations to the tenant selected by the current scenario.
   */
  const domainModel = () => MailDomain.bindKnex(current);

  /**
   * Bind sender operations to the tenant selected by the current scenario.
   */
  const senderModel = () => MailSender.bindKnex(current);

  /**
   * Reads the code from the intercepted platform message, just as the mailbox owner would.
   */
  function lastCode(): string {
    const mail: Mail = mailer.send.mock.calls.at(-1)[0];
    expect(mail.html).toContain(mail.data.code);
    return String(mail.data.code);
  }

  /**
   * Responds to one API request without using a real Resend account.
   */
  function reply(body: unknown, status = 200) {
    provider.mockResolvedValueOnce(Response.json(body, { status }));
  }

  /** Builds two disposable databases and substitutes only external boundaries and user identity. */
  beforeAll(async () => {
    jest.spyOn(global, 'fetch').mockImplementation(provider);
    const fixture = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          envFilePath: ENV_FILE_PATHS,
          load: [
            tenantDatabase,
            /**
             * Keep all credentials and identities independent of the developer's mail configuration.
             */
            () => ({
              mail: {
                from: { address: 'no-reply@platform.test' },
                resendApiKey: 'test-only',
              },
            }),
          ],
        }),
        MailSendersModule,
      ],
    })
      .overrideProvider(MailDomain.name)
      .useValue(domainModel)
      .overrideProvider(MailSender.name)
      .useValue(senderModel)
      .overrideProvider(MailTransporter)
      .useValue(mailer)
      .overrideGuard(AuthorizationGuard)
      .useValue({
        /**
         * Supply an ability while retaining the real permission guard.
         */
        canActivate(context: ExecutionContext) {
          context.switchToHttp().getRequest().ability = {
            /**
             * Gate all endpoints on the same preference permission.
             */
            can: (action: string, subject: string) =>
              canEdit && action === 'Mutate' && subject === 'Preferences',
          };
          return true;
        },
      })
      .compile();
    const config = fixture.get(ConfigService);
    const { client, host, user, port, password } = config.get('tenantDatabase');
    const connection = { host, user, port, password };
    admin = knex({ client, connection: { ...connection } });
    for (let i = 0; i < 2; i++) {
      const database =
        'bigcapital_tenant_mail_' + randomUUID().replace(/-/g, '');
      await admin.raw('CREATE DATABASE ??', [database]);
      const db = knex({
        client,
        connection: { ...connection, database },
        ...knexSnakeCaseMappers({ upperCase: true }),
      });
      tenants.set(database, db);
      await up(db);
    }
    app = fixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    app.useGlobalInterceptors(new SerializeInterceptor(new Reflector()));
    await app.init();
    service = app.get(MailSendersService);
  });

  /** Clean up only the databases created by this suite. */
  afterAll(async () => {
    jest.restoreAllMocks();
    for (const [database, db] of tenants) {
      try {
        await down(db);
      } finally {
        await db.destroy();
        await admin.raw('DROP DATABASE ??', [database]);
      }
    }
    await admin?.destroy();
    await app?.close();
  });

  /** Isolate each scenario, including mocked provider responses. */
  beforeEach(async () => {
    current = [...tenants.values()][0];
    await domainModel().query().delete();
    canEdit = true;
    mailer.send.mockReset();
    provider.mockReset();
  });

  /** Exercises the full API and checks that no provider ID, code or secret leaks into settings. */
  it('checks inbox access and DNS separately and rechecks the sender in the delivery tenant', async () => {
    const http = request(app.getHttpServer());
    const added = await http
      .post('/mail-senders')
      .send({
        ...address,
        email: 'Billing@Example.COM',
        verified: true,
        resend_id: 'foreign-id',
      })
      .expect(200);
    const [entry] = added.body.domains;
    const [{ id }] = entry.senders;
    expect(added.body.fallback_email).toBe('no-reply@platform.test');
    expect(entry.senders[0]).toEqual({
      id,
      ...address,
      primary: true,
      verified: false,
    });
    expect(mailer.send.mock.calls[0][0].to).toBe(address.email);
    const code = lastCode();
    const path = '/mail-senders/domains/' + entry.id;
    await http.post(path + '/connect').expect(400);
    await http.post('/mail-senders/' + id + '/resend').expect(429);
    await http
      .post('/mail-senders/' + id + '/verify')
      .send({ code })
      .expect(200);
    await http
      .post('/mail-senders/' + id + '/verify')
      .send({ code })
      .expect(409);
    expect(provider).not.toHaveBeenCalled();
    reply(domain);
    const connected = await http.post(path + '/connect').expect(200);
    expect(provider).toHaveBeenCalledWith(
      'https://api.resend.com/domains',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: domain.name }),
      }),
    );
    expect(connected.body.domains[0].records).toEqual(domain.records);
    expect(connected.text).not.toContain(domain.id);
    expect(connected.text).not.toContain('code_hash');
    expect(connected.text).not.toContain('test-only');
    expect(await service.getVerifiedSenders()).toEqual([]);
    reply({ id: domain.id });
    reply({ ...domain, status: 'pending' });
    await http.post(path + '/verify').expect(200);
    expect(await service.resolveSender(address.email)).toBeNull();
    reply({ ...domain, status: 'verified' });
    await http.post(path + '/refresh').expect(200);
    expect(await service.getVerifiedSenders()).toEqual([
      { label: address.name, mail: address.email, primary: true },
    ]);
    const first = current;
    current = [...tenants.values()][1];
    await http.post(path + '/connect').expect(404);
    await http.post(path + '/refresh').expect(404);
    await http.delete(path).expect(404);
    expect(await service.resolveSender(address.email)).toBeNull();
    expect(provider).toHaveBeenCalledTimes(4);
    current = first;
    reply({ ...domain, status: 'verified' });
    expect(await service.resolveSender(address.email)).toEqual({
      address: address.email,
      name: address.name,
    });
    reply({ ...domain, status: 'temporary_failure' });
    expect(await service.resolveSender(address.email)).toBeNull();
    expect(await service.getVerifiedSenders()).toEqual([]);
    reply({ id: domain.id, deleted: true });
    await http.delete(path).expect(200);
    expect(provider).toHaveBeenLastCalledWith(
      'https://api.resend.com/domains/' + domain.id,
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect((await service.getSettings()).domains[0].status).toBe('unconnected');
  });

  /** Duplicate addresses must not trigger another code or change the original sender. */
  it('returns a conflict for a duplicate mailbox on the same domain', async () => {
    const http = request(app.getHttpServer());
    const added = await http.post('/mail-senders').send(address).expect(200);
    await http
      .post('/mail-senders')
      .send({ name: 'Duplicate', email: address.email.toUpperCase() })
      .expect(409);
    await http.get('/mail-senders').expect(200, added.body);
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });

  /** Keeps the platform address visible without allowing changes on SMTP-only installations. */
  it('disables custom sender operations when Resend is unavailable', async () => {
    const http = request(app.getHttpServer());
    const enabled = jest
      .spyOn(app.get(ResendDomains), 'enabled', 'get')
      .mockReturnValue(false);
    try {
      await http.get('/mail-senders').expect(200, {
        enabled: false,
        fallback_email: 'no-reply@platform.test',
        domains: [],
      });
      await http.post('/mail-senders').send(address).expect(503);
      await http.delete('/mail-senders/domains/1').expect(503);
      expect(mailer.send).not.toHaveBeenCalled();
      expect(provider).not.toHaveBeenCalled();
    } finally {
      enabled.mockRestore();
    }
  });

  /** A provider error must never turn an unrelated or disabled domain into an approved sender. */
  it('checks provider identities and handles suspended or missing domains', async () => {
    const [entry] = (await service.create(address)).domains;
    const id = entry.senders[0].id;
    await service.verifySender(id, lastCode());
    const renamed = await request(app.getHttpServer())
      .put('/mail-senders/' + id)
      .send({ name: 'Accounts', email: 'other@example.com' })
      .expect(200);
    expect(renamed.body.domains[0].senders[0]).toMatchObject({
      name: 'Accounts',
      email: address.email,
      verified: true,
    });
    const verified = { ...domain, status: 'verified' };
    reply(verified);
    await service.connect(entry.id);
    reply({ ...verified, id: 'another-id' });
    expect(await service.resolveSender(address.email)).toBeNull();
    reply({ ...verified, name: 'somewhere.example' });
    expect(await service.resolveSender(address.email)).toBeNull();
    reply({ ...verified, records: [{}] });
    expect(await service.resolveSender(address.email)).toBeNull();
    reply({}, 429);
    expect(await service.resolveSender(address.email)).toBeNull();
    reply({ ...verified, capabilities: { sending: 'disabled' } });
    expect(await service.resolveSender(address.email)).toBeNull();
    expect((await service.getSettings()).domains[0].status).toBe(
      'sending_disabled',
    );
    expect(await service.getVerifiedSenders()).toEqual([]);
    reply(verified);
    await service.refresh(entry.id);
    expect(await service.getVerifiedSenders()).toHaveLength(1);
    reply({}, 404);
    expect(await service.resolveSender(address.email)).toBeNull();
    expect((await service.getSettings()).domains[0].status).toBe('missing');
    expect(await service.getVerifiedSenders()).toEqual([]);
  });

  /** A stale verified status alone must never authorize a mailbox for delivery. */
  it('requires a provider registration for both primary selection and delivery', async () => {
    const unregistered = await domainModel().query().insert({
      name: domain.name,
      status: 'verified',
    });
    const sender = await unregistered.$relatedQuery('senders').insert({
      ...address,
      verified: true,
    });

    expect(await service.getVerifiedSenders()).toEqual([]);
    await expect(service.setPrimary(sender.id)).rejects.toMatchObject({
      status: 400,
    });
    expect(await service.resolveSender(address.email)).toBeNull();
    expect(provider).not.toHaveBeenCalled();
  });

  /** Prevents use of another organization's domain and keeps the last local link on provider errors. */
  it('groups addresses, enforces primary eligibility and releases only the last sender’s domain', async () => {
    const [entry] = (await service.create(address)).domains;
    const first = entry.senders[0].id;
    await service.verifySender(first, lastCode());
    reply({ message: 'Domain already exists' }, 422);
    await expect(service.connect(entry.id)).rejects.toMatchObject({
      status: 409,
    });
    expect((await service.getSettings()).domains[0].status).toBe('unconnected');
    reply({ ...domain, status: 'verified' });
    await service.connect(entry.id);
    const settings = await service.create({
      name: 'Help',
      email: 'support@example.com',
    });
    expect(settings.domains).toHaveLength(1);
    const second = settings.domains[0].senders[1].id;
    await expect(service.setPrimary(second)).rejects.toMatchObject({
      status: 400,
    });
    await service.verifySender(second, lastCode());
    await service.setPrimary(second);
    expect((await service.getVerifiedSenders())[1].primary).toBe(true);
    await service.remove(second);
    expect((await service.getVerifiedSenders())[0].primary).toBe(true);
    expect(provider).toHaveBeenCalledTimes(2);
    reply({}, 503);
    await expect(service.remove(first)).rejects.toMatchObject({ status: 502 });
    expect(await service.getVerifiedSenders()).toHaveLength(1);
    reply({}, 404);
    expect((await service.remove(first)).domains).toEqual([]);
  });

  /** Confirms that a late verification result cannot reconnect a disconnected domain. */
  it('keeps a domain disconnected when a provider lookup finishes late', async () => {
    const [entry] = (await service.create(address)).domains;
    await service.verifySender(entry.senders[0].id, lastCode());
    const verified = { ...domain, status: 'verified' };
    reply(verified);
    await service.connect(entry.id);
    provider.mockImplementationOnce(
      /**
       * Disconnect while the worker waits for a successful provider response.
       */
      async () => {
        reply({ id: domain.id, deleted: true });
        await service.disconnect(entry.id);
        return Response.json(verified);
      },
    );
    expect(await service.resolveSender(address.email)).toBeNull();
    expect((await service.getSettings()).domains[0].status).toBe('unconnected');
  });

  /** Exercises workspace cleanup in two tenants without deleting their databases. */
  it('releases only the deleting workspace’s connected domains', async () => {
    const [entry] = (await service.create(address)).domains;
    await service.verifySender(entry.senders[0].id, lastCode());
    reply(domain);
    await service.connect(entry.id);
    const first = current;
    current = [...tenants.values()][1];
    await down(current);
    try {
      await service.releaseWorkspaceDomains();
    } finally {
      await up(current);
    }
    await service.releaseWorkspaceDomains();
    expect(provider).toHaveBeenCalledTimes(1);
    current = first;
    reply({ id: domain.id, deleted: true });
    await service.releaseWorkspaceDomains();
    expect(provider).toHaveBeenCalledTimes(2);
    expect(provider).toHaveBeenLastCalledWith(
      'https://api.resend.com/domains/' + domain.id,
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  /** Checks mutation permissions, reserved domains and header validation before sending a code. */
  it('rejects unauthorized settings and malformed sender identities', async () => {
    const http = request(app.getHttpServer());
    canEdit = false;
    await http.get('/mail-senders').expect(403);
    await http.post('/mail-senders').send(address).expect(403);
    canEdit = true;
    await http
      .post('/mail-senders')
      .send({ ...address, email: 'admin@PLATFORM.test' })
      .expect(400);
    await http
      .post('/mail-senders')
      .send({ ...address, name: 'X\r\nBcc: recipient' })
      .expect(400);
    await http
      .post('/mail-senders')
      .send({ ...address, email: 'bad address' })
      .expect(400);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  /** Failed sends, expired codes and exhausted attempts cannot activate a sender. */
  it('allows a retry after SMTP failure and limits verification attempts', async () => {
    mailer.send.mockRejectedValueOnce(new Error('delivery failed'));
    await expect(service.create(address)).rejects.toMatchObject({
      status: 502,
    });
    const id = (await service.getSettings()).domains[0].senders[0].id;
    await service.resendCode(id);
    const code = lastCode();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      await expect(service.verifySender(id, wrong)).rejects.toMatchObject({
        status: 400,
      });
    }
    await expect(service.verifySender(id, code)).rejects.toMatchObject({
      status: 400,
    });
    await senderModel()
      .query()
      .findById(id)
      .patch({ codeSentAt: new Date(0), codeAttempts: 0 });
    await expect(service.verifySender(id, code)).rejects.toMatchObject({
      status: 400,
    });
    await service.resendCode(id);
    await service.verifySender(id, lastCode());
  });
});
