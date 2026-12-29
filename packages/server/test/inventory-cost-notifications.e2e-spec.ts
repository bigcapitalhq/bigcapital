import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Job } from 'bullmq';
import type { Knex } from 'knex';
import { ClsModule, ClsService } from 'nestjs-cls';
import { io, type Socket } from 'socket.io-client';
import { ENV_FILE_PATHS } from '@/common/config/env';
import systemDatabase from '@/common/config/system-database';
import { events } from '@/common/events/events';
import { AuthSocketAuthorizationService } from '@/modules/Auth/commands/AuthSocketAuthorization.service';
import { MfaMethodRegistry } from '@/modules/Auth/two-factor/methods/MfaMethodRegistry.service';
import { TwoFactorPolicyService } from '@/modules/Auth/two-factor/TwoFactorPolicy.service';
import { InventoryComputeCostService } from '@/modules/InventoryCost/commands/InventoryComputeCost.service';
import { ComputeItemCostProcessor } from '@/modules/InventoryCost/processors/ComputeItemCost.processor';
import { CreateNotificationService } from '@/modules/Notifications/commands/CreateNotification.service';
import { Notification } from '@/modules/Notifications/models/Notification.model';
import { GetNotificationsService } from '@/modules/Notifications/queries/GetNotifications.service';
import { InventoryCostNotificationsSubscriber } from '@/modules/Notifications/subscribers/InventoryCostNotifications.subscriber';
import { SocketGateway } from '@/modules/Socket/Socket.gateway';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { SystemKnexConnection } from '@/modules/System/SystemDB/SystemDB.constants';
import { SystemDatabaseModule } from '@/modules/System/SystemDB/SystemDB.module';
import { SystemModelsModule } from '@/modules/System/SystemModels/SystemModels.module';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';

describe('Inventory cost completion notifications', () => {
  let app: INestApplication;
  let cls: ClsService;
  let system: Knex.Transaction;
  const workspaces = new Map<string, Knex.Transaction>();
  const clients: Socket[] = [];
  const first = 'inventory-first';
  const second = 'inventory-second';
  let tenants: number[];

  /**
   * Creates a private notifications table on a dedicated connection for each workspace.
   */
  async function createWorkspace(organizationId: string) {
    const db = await app.get<Knex>(SystemKnexConnection).transaction();
    workspaces.set(organizationId, db);
    await db.raw(
      `CREATE TEMPORARY TABLE ?? (
      id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, title VARCHAR(255),
      message TEXT, type VARCHAR(32), category VARCHAR(32), metadata JSON,
      read_at TIMESTAMP NULL, created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL
    )`,
      [Notification.tableName],
    );
    const [id] = await system('tenants').insert({ organizationId });
    return id;
  }

  /**
   * Signs a session for a user belonging to both workspaces.
   */
  async function createUser() {
    const [userId] = await system('users').insert({
      active: true,
      verified: true,
    });
    for (const tenantId of tenants) {
      await system('user_tenants').insert({ userId, tenantId });
    }
    const token = app.get(JwtService).sign({ sub: String(userId) });
    return { userId, token };
  }

  /**
   * Records notifications on one authenticated tab until the delivery checkpoint.
   */
  async function connectTab(
    organizationId: string,
    { userId, token }: { userId: number; token: string },
  ) {
    const socket = io(await app.getUrl(), {
      path: '/socket',
      auth: { organizationId, token },
      reconnection: false,
    });
    clients.push(socket);
    const received: Notification[] = [];
    socket.on('NOTIFICATION', (notification) => received.push(notification));
    socket.on('checkpoint', (ack) => ack());
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    return { organizationId, userId, received };
  }

  /**
   * Checks both delivery channels for missing, duplicate or unrelated notices.
   */
  async function expectNotifications(
    tab: Awaited<ReturnType<typeof connectTab>>,
    expected: Partial<Notification>[],
  ) {
    const { organizationId, userId, received } = tab;
    const { notifications } = await cls.run(() => {
      cls.set('organizationId', organizationId);
      cls.set('userId', userId);
      return app.get(GetNotificationsService).getNotifications(userId);
    });
    expect(notifications).toMatchObject(expected);
    expect(received).toMatchObject(expected);
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          envFilePath: ENV_FILE_PATHS,
          load: [systemDatabase],
          isGlobal: true,
        }),
        ClsModule.forRoot({ global: true }),
        EventEmitterModule.forRoot(),
        JwtModule.register({
          secret: 'inventory-notifications-test',
          signOptions: { expiresIn: '1d' },
        }),
        SystemDatabaseModule,
        SystemModelsModule,
      ],
      providers: [
        TenancyContext,
        SocketGateway,
        AuthSocketAuthorizationService,
        ComputeItemCostProcessor,
        InventoryCostNotificationsSubscriber,
        CreateNotificationService,
        GetNotificationsService,
        {
          provide: InventoryComputeCostService,
          useValue: { computeItemCost: jest.fn() },
        },
        {
          provide: Notification.name,
          /**
           * Binds reads and writes to the current job or dashboard workspace.
           */
          useValue: () =>
            Notification.bindKnex(workspaces.get(cls.get('organizationId'))),
        },
        {
          provide: TenantModel.name,
          useValue: {
            /**
             * Reads the uncommitted workspace fixtures.
             */
            query: () => TenantModel.query(system),
          },
        },
        {
          provide: UserTenant.name,
          useValue: {
            /**
             * Reads the uncommitted workspace fixtures.
             */
            query: () => UserTenant.query(system),
          },
        },
        {
          provide: TwoFactorPolicyService,
          useValue: { isRequiredForTenant: jest.fn().mockResolvedValue(false) },
        },
        { provide: MfaMethodRegistry, useValue: { hasAnyEnrolled: jest.fn() } },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
    cls = app.get(ClsService);
  });

  beforeEach(async () => {
    system = await app.get<Knex>(SystemKnexConnection).transaction();
    tenants = [await createWorkspace(first), await createWorkspace(second)];
  });

  afterEach(async () => {
    for (const socket of clients.splice(0)) socket.close();
    for (const db of workspaces.values()) {
      await db.raw('DROP TEMPORARY TABLE IF EXISTS ??', [
        Notification.tableName,
      ]);
      await db.rollback();
    }
    workspaces.clear();
    await system?.rollback();
  });

  afterAll(async () => {
    await app.get<Knex>(SystemKnexConnection).destroy();
    await app.close();
  });

  it('ignores a completion whose workspace differs from the job context', async () => {
    const owner = await createUser();
    const primary = await connectTab(first, owner);
    const otherWorkspace = await connectTab(second, owner);

    await cls.run(() => {
      cls.set('organizationId', first);
      return app
        .get(EventEmitter2)
        .emitAsync(events.inventory.onComputeItemCostJobCompleted, {
          organizationId: second,
          itemId: 1,
          startingDate: '2026-01-01',
        });
    });
    await app.get(SocketGateway).server.timeout(2000).emitWithAck('checkpoint');

    await expectNotifications(primary, []);
    await expectNotifications(otherWorkspace, []);
  });

  it('matches each tab to its saved notices for personal and automated jobs on the same item number', async () => {
    const owner = await createUser();
    const coworker = await createUser();
    const primary = await connectTab(first, owner);
    const anotherTab = await connectTab(first, owner);
    const otherUser = await connectTab(first, coworker);
    const otherWorkspace = await connectTab(second, owner);
    const otherMember = await connectTab(second, coworker);

    const worker = await app.resolve(ComputeItemCostProcessor);
    const personal = { itemId: 1, startingDate: '2026-01-01T00:00:00.000Z' };
    const automated = { itemId: 1, startingDate: '2026-02-01T00:00:00.000Z' };
    await worker.process({
      data: { organizationId: first, userId: owner.userId, ...personal },
    } as Job);
    await worker.process({
      data: { organizationId: second, ...automated },
    } as Job);
    // Every tab must acknowledge all preceding messages before checking exclusions.
    await app.get(SocketGateway).server.timeout(2000).emitWithAck('checkpoint');

    const targeted = [{ userId: owner.userId, metadata: personal }];
    const broadcast = [{ userId: null, metadata: automated }];
    await expectNotifications(primary, targeted);
    await expectNotifications(anotherTab, targeted);
    await expectNotifications(otherUser, []);
    await expectNotifications(otherWorkspace, broadcast);
    await expectNotifications(otherMember, broadcast);
  });
});
