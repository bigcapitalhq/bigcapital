import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import type { Job, Queue } from 'bullmq';
import type { Knex } from 'knex';
import { ClsModule, ClsService } from 'nestjs-cls';
import { ENV_FILE_PATHS } from '@/common/config/env';
import systemDatabase from '@/common/config/system-database';
import tenantDatabase from '@/common/config/tenant-database';
import { BankingPlaidWebhooksController } from '@/modules/BankingPlaid/BankingPlaidWebhooks.controller';
import { SetupPlaidItemTenantService } from '@/modules/BankingPlaid/command/SetupPlaidItemTenant.service';
import { PlaidFetchTransactionsProcessor } from '@/modules/BankingPlaid/jobs/PlaidFetchTransactionsJob';
import { SystemPlaidItem } from '@/modules/BankingPlaid/models/SystemPlaidItem';
import { RecognizeSyncedBankTranasctionsSubscriber } from '@/modules/BankingPlaid/subscribers/RecognizeSyncedBankTransactions.subscriber';
import { RecognizeUncategorizedTransactionsJob } from '@/modules/BankingTranasctionsRegonize/_types';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { SystemKnexConnection } from '@/modules/System/SystemDB/SystemDB.constants';
import { SystemDatabaseModule } from '@/modules/System/SystemDB/SystemDB.module';
import { SystemModelsModule } from '@/modules/System/SystemModels/SystemModels.module';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { TenancyDatabaseModule } from '@/modules/Tenancy/TenancyDB/TenancyDB.module';

describe('Plaid sync workspace resolution', () => {
  let app: TestingModule;
  let trx: Knex.Transaction;
  let cls: ClsService;
  let service: SetupPlaidItemTenantService;
  let plaidItemId: string;

  beforeAll(async () => {
    app = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          envFilePath: ENV_FILE_PATHS,
          load: [systemDatabase, tenantDatabase],
          isGlobal: true,
        }),
        ClsModule.forRoot({ global: true }),
        SystemDatabaseModule,
        SystemModelsModule,
        TenancyDatabaseModule,
      ],
      providers: [TenancyContext],
    }).compile();
    await app.init();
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
    const [tenantId] = await trx('tenants').insert({
      organizationId: 'secondary',
    });
    plaidItemId = `test-item-${tenantId}`;
    await trx('plaid_items').insert({ tenantId, plaidItemId });
  });

  afterEach(async () => {
    await trx.rollback();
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
