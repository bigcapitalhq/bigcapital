import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Job, Queue } from 'bullmq';
import type { Knex } from 'knex';
import { ClsModule, ClsService } from 'nestjs-cls';
import { io, type Socket } from 'socket.io-client';
import { ENV_FILE_PATHS } from '@/common/config/env';
import systemDatabase from '@/common/config/system-database';
import tenantDatabase from '@/common/config/tenant-database';
import { events } from '@/common/events/events';
import { AuthSocketAuthorizationService } from '@/modules/Auth/commands/AuthSocketAuthorization.service';
import { TwoFactorPolicyService } from '@/modules/Auth/two-factor/TwoFactorPolicy.service';
import { MfaMethodRegistry } from '@/modules/Auth/two-factor/methods/MfaMethodRegistry.service';
import { BankingPlaidWebhooksController } from '@/modules/BankingPlaid/BankingPlaidWebhooks.controller';
import { SetupPlaidItemTenantService } from '@/modules/BankingPlaid/command/SetupPlaidItemTenant.service';
import { PlaidFetchTransactionsProcessor } from '@/modules/BankingPlaid/jobs/PlaidFetchTransactionsJob';
import { SystemPlaidItem } from '@/modules/BankingPlaid/models/SystemPlaidItem';
import { RecognizeSyncedBankTranasctionsSubscriber } from '@/modules/BankingPlaid/subscribers/RecognizeSyncedBankTransactions.subscriber';
import { RecognizeUncategorizedTransactionsJob } from '@/modules/BankingTranasctionsRegonize/_types';
import { SocketGateway } from '@/modules/Socket/Socket.gateway';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { SystemKnexConnection } from '@/modules/System/SystemDB/SystemDB.constants';
import { SystemDatabaseModule } from '@/modules/System/SystemDB/SystemDB.module';
import { SystemModelsModule } from '@/modules/System/SystemModels/SystemModels.module';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { TenancyDatabaseModule } from '@/modules/Tenancy/TenancyDB/TenancyDB.module';

describe('Plaid sync workspace resolution', () => {
  let app: INestApplication;
  let trx: Knex.Transaction;
  let cls: ClsService;
  let service: SetupPlaidItemTenantService;
  let plaidItemId: string;
  let tenantId: number;
  const clients: Socket[] = [];
  const isRequiredForTenant = jest.fn().mockResolvedValue(false);

  /**
   * Connects a dashboard and records any Plaid notifications it receives.
   */
  async function connectDashboard(organizationId: string, token: string) {
    const socket = io(await app.getUrl(), {
      path: '/socket',
      auth: { organizationId, token },
      reconnectionDelay: 10,
      reconnectionAttempts: 2,
    });
    clients.push(socket);
    const notified = jest.fn();
    socket.on('NEW_TRANSACTIONS_DATA', notified);
    socket.on('checkpoint', (ack) => ack());
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
      socket.io.once('reconnect_failed', () =>
        reject(new Error('Reconnect failed')),
      );
    });
    return { socket, notified };
  }

  /**
   * Signs a session for a verified user with the specified workspace memberships.
   */
  async function createUser(tenantIds: number[]) {
    const [userId] = await trx('users').insert({
      active: true,
      verified: true,
    });
    await trx('user_tenants').insert(
      tenantIds.map((tenantId) => ({ userId, tenantId })),
    );
    const token = app.get(JwtService).sign({ sub: String(userId) });
    return { userId, token };
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          envFilePath: ENV_FILE_PATHS,
          load: [systemDatabase, tenantDatabase],
          isGlobal: true,
        }),
        ClsModule.forRoot({ global: true }),
        EventEmitterModule.forRoot(),
        JwtModule.register({
          secret: 'plaid-socket-test',
          signOptions: { expiresIn: '1d' },
        }),
        SystemDatabaseModule,
        SystemModelsModule,
        TenancyDatabaseModule,
      ],
      providers: [
        TenancyContext,
        SocketGateway,
        AuthSocketAuthorizationService,
        {
          provide: TenantModel.name,
          useValue: { query: () => TenantModel.query(trx) },
        },
        {
          provide: UserTenant.name,
          useValue: { query: () => UserTenant.query(trx) },
        },
        {
          provide: TwoFactorPolicyService,
          useValue: { isRequiredForTenant },
        },
        { provide: MfaMethodRegistry, useValue: { hasAnyEnrolled: jest.fn() } },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
    cls = app.get(ClsService);
  });

  afterAll(async () => {
    await app.get<Knex>(SystemKnexConnection).destroy();
    await app.close();
  });

  beforeEach(async () => {
    trx = await app.get<Knex>(SystemKnexConnection).transaction();
    service = new SetupPlaidItemTenantService(
      cls,
      SystemPlaidItem.bindKnex(trx),
      TenantModel.bindKnex(trx),
    );

    // No user or membership is required to sync this workspace.
    [tenantId] = await trx('tenants').insert({
      organizationId: 'secondary',
    });
    plaidItemId = `test-item-${tenantId}`;
    await trx('plaid_items').insert({ tenantId, plaidItemId });
  });

  afterEach(async () => {
    clients.splice(0).forEach((socket) => socket.close());
    await trx.rollback();
  });

  it('sends a payload-free sync event only to dashboards viewing the owning workspace', async () => {
    const [primaryId] = await trx('tenants').insert({
      organizationId: 'primary',
    });
    const { token } = await createUser([primaryId, tenantId]);
    const otherUser = await createUser([primaryId]);
    const primary = await connectDashboard('primary', token);
    const secondary = await connectDashboard('secondary', token);
    const unrelated = await connectDashboard('primary', otherUser.token);
    const gateway = app.get(SocketGateway);
    const worker = new PlaidFetchTransactionsProcessor(
      { updateTransactions: jest.fn() } as any,
      service,
      gateway,
      app.get(EventEmitter2),
    );

    await worker.process({ data: { plaidItemId } } as Job);
    // An acknowledgment from each socket confirms delivery of all preceding events.
    await gateway.server.timeout(2000).emitWithAck('checkpoint');

    expect(primary.notified).not.toHaveBeenCalled();
    expect(unrelated.notified).not.toHaveBeenCalled();
    expect(secondary.notified.mock.calls).toEqual([[]]);
  });

  it('refreshes only the importing workspace once rule matches commit', async () => {
    const [otherId] = await trx('tenants').insert({ organizationId: 'other' });
    const { token } = await createUser([tenantId, otherId]);
    const owner = await connectDashboard('secondary', token);
    const other = await connectDashboard('other', token);
    const recognized = jest.fn();
    const unrelated = jest.fn();
    owner.socket.on('BANK_TRANSACTIONS_RECOGNIZED', recognized);
    other.socket.on('BANK_TRANSACTIONS_RECOGNIZED', unrelated);
    const gateway = app.get(SocketGateway);
    const recognition = await trx.transaction();

    await cls.run(async () => {
      cls.set('organizationId', 'secondary');
      await app
        .get(EventEmitter2)
        .emitAsync(events.bankRecognize.onRecognized, {
          recognizedCount: 1,
          uncategorizedTransactionIds: [101],
          trx: recognition,
        });
    });
    await gateway.server.timeout(2000).emitWithAck('checkpoint');
    expect(recognized).not.toHaveBeenCalled();

    await recognition.commit();
    await gateway.server.timeout(2000).emitWithAck('checkpoint');
    expect(recognized.mock.calls).toEqual([[]]);
    expect(unrelated).not.toHaveBeenCalled();
  });

  it('rejects attempts to subscribe to another workspace', async () => {
    const [otherId] = await trx('tenants').insert({ organizationId: 'other' });
    const { token } = await createUser([otherId]);
    await expect(connectDashboard('secondary', token)).rejects.toThrow(
      'Unauthorized',
    );
  });

  it('rejects invalid tokens and sessions missing required two-factor enrollment', async () => {
    const { token } = await createUser([tenantId]);
    await expect(connectDashboard('secondary', 'invalid')).rejects.toThrow(
      'Unauthorized',
    );
    isRequiredForTenant.mockResolvedValueOnce(true);
    await expect(connectDashboard('secondary', token)).rejects.toThrow(
      'Unauthorized',
    );
  });

  it('reconnects after a temporary failure checking workspace access', async () => {
    const { token } = await createUser([tenantId]);
    isRequiredForTenant.mockRejectedValueOnce(
      new Error('Database unavailable'),
    );
    const { notified } = await connectDashboard('secondary', token);
    const gateway = app.get(SocketGateway);
    gateway.emitNewTransactionsData(tenantId);
    await gateway.server.timeout(2000).emitWithAck('checkpoint');
    expect(notified).toHaveBeenCalledTimes(1);
  });

  it('disconnects a deactivated user from the workspace', async () => {
    const { userId, token } = await createUser([tenantId]);
    const { socket } = await connectDashboard('secondary', token);
    const disconnected = new Promise<string>((resolve) =>
      socket.once('disconnect', resolve),
    );
    await app.get(EventEmitter2).emitAsync(events.tenantUser.onInactivated, {
      tenantUser: { systemUserId: userId },
    });
    await expect(disconnected).resolves.toBe('io server disconnect');
  });

  it('imports as the system and queues recognition for the same workspace after commit', async () => {
    const add = jest.fn();
    const subscriber = new RecognizeSyncedBankTranasctionsSubscriber(
      app.get(TenancyContext),
      { add } as unknown as Queue,
    );
    const sync = await trx.transaction();
    const updateTransactions = jest.fn(async () => {
      expect(cls.get('organizationId')).toBe('secondary');
      expect(cls.get('tenantId')).toBe(tenantId);
      expect(cls.get('userId')).toBeUndefined();
      expect(cls.getProxy(TENANCY_DB_CONNECTION)).toBeDefined();
      await subscriber.handleRecognizeSyncedBankTransactions({
        plaidAccountId: 1,
        batch: 'import-batch',
        trx: sync,
      });
    });
    const worker = new PlaidFetchTransactionsProcessor(
      { updateTransactions } as any,
      service,
      { emitNewTransactionsData: jest.fn() } as any,
      app.get(EventEmitter2),
    );

    await worker.process({ data: { plaidItemId } } as Job);
    expect(updateTransactions).toHaveBeenCalledWith(plaidItemId);
    expect(add).not.toHaveBeenCalled();

    await sync.commit();
    await new Promise(setImmediate);
    expect(add).toHaveBeenCalledWith(RecognizeUncategorizedTransactionsJob, {
      organizationId: 'secondary',
      transactionsCriteria: { batch: 'import-batch' },
    });
  });

  it('handles verified webhooks without inheriting or overwriting a caller identity', async () => {
    const webhooks = jest.fn(async () => {
      expect(cls.get('organizationId')).toBe('secondary');
      expect(cls.get('tenantId')).toBe(tenantId);
      expect(cls.get('userId')).toBeUndefined();
    });
    const controller = new BankingPlaidWebhooksController(
      { webhooks } as any,
      service,
      { verifyWebhook: jest.fn() } as any,
    );

    await cls.run(async () => {
      cls.set('organizationId', 'primary');
      cls.set('userId', 42);
      await controller.webhooks({} as any, 'signature', {
        itemId: plaidItemId,
        webhookType: 'TRANSACTIONS',
        webhookCode: 'SYNC_UPDATES_AVAILABLE',
      });
      expect(webhooks).toHaveBeenCalledWith(
        plaidItemId,
        'TRANSACTIONS',
        'SYNC_UPDATES_AVAILABLE',
      );
      expect(cls.get('organizationId')).toBe('primary');
      expect(cls.get('tenantId')).toBeUndefined();
      expect(cls.get('userId')).toBe(42);
    });
  });

  it('rejects an unknown item before accessing any workspace', async () => {
    const callback = jest.fn();
    await expect(
      service.setupPlaidTenant(`unknown-${plaidItemId}`, callback),
    ).rejects.toThrow('Plaid item not found');
    expect(callback).not.toHaveBeenCalled();
  });
});
