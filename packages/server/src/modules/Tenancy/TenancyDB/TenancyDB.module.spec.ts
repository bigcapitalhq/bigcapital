import { TenantTransactionUsage } from '@/modules/Subscription/models/TenantTransactionUsage';
import { TenantTransactionUsageRecord } from '@/modules/Subscription/models/TenantTransactionUsageRecord';
import { SYSTEM_DATABASE_SCHEMA } from './TenancyDB.constants';
import { tenancyDatabaseConnectionFactory } from './TenancyDB.module';

/** Exercises tenant connection naming and cross-database model queries. */
describe('tenancyDatabaseConnectionFactory', () => {
  /**
   * Builds a tenant connection without opening a database session.
   */
  const createConnection = async (
    dbNamePrefix: string,
    organizationId: string,
  ) => {
    const config: Record<string, unknown> = {
      'systemDatabase.databaseName': 'Bigcapital_Billing',
      'tenantDatabase.client': 'mysql',
      'tenantDatabase.host': 'localhost',
      'tenantDatabase.port': 3306,
      'tenantDatabase.user': 'user',
      'tenantDatabase.password': 'password',
      'tenantDatabase.dbNamePrefix': dbNamePrefix,
    };
    const configService = { get: (key: string) => config[key] } as any;
    const cls = { get: () => organizationId } as any;

    const getConnection = await tenancyDatabaseConnectionFactory(
      configService,
      cls,
    );
    return getConnection();
  };

  /** Preserves the system database's case while mapping the usage models and their keys. */
  it('qualifies system model queries inside a tenant transaction', async () => {
    const connection = await createConnection('bigcapital_tenant_', 'usage');
    try {
      const totals = TenantTransactionUsage.query(connection).withSchema(
        SYSTEM_DATABASE_SCHEMA,
      );
      const records = TenantTransactionUsageRecord.query(connection).withSchema(
        SYSTEM_DATABASE_SCHEMA,
      );
      const total = totals
        .clone()
        .findById(9)
        .select('used')
        .forUpdate()
        .toKnexQuery()
        .toSQL();
      const record = records
        .clone()
        .findById([9, 'Bill:7'])
        .select('units')
        .toKnexQuery()
        .toSQL();
      expect(total.sql).toContain(
        '`Bigcapital_Billing`.`TENANT_TRANSACTION_USAGE`',
      );
      expect(total.sql).toContain('`TENANT_ID` = ?');
      expect(total.sql).toContain('for update');
      expect(record.sql).toContain(
        '`Bigcapital_Billing`.`TENANT_TRANSACTION_USAGE_RECORDS`',
      );
      expect(record.sql).toContain('`USAGE_KEY` = ?');
      expect(record.bindings).toEqual([9, 'Bill:7']);
    } finally {
      await connection.destroy();
    }
  });

  it('connects to the tenant database named with the configured prefix', async () => {
    const connection = await createConnection(
      'bigcapital_integration_tenant_',
      'org-custom-prefix',
    );

    expect(connection.client.config.connection.database).toBe(
      'bigcapital_integration_tenant_org-custom-prefix',
    );
    await connection.destroy();
  });

  it('still uses the default prefix when that is the configured one', async () => {
    const connection = await createConnection(
      'bigcapital_tenant_',
      'org-default-prefix',
    );

    expect(connection.client.config.connection.database).toBe(
      'bigcapital_tenant_org-default-prefix',
    );
    await connection.destroy();
  });
});
