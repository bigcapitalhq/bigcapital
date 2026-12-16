import knex from 'knex';
import { knexSnakeCaseMappers } from 'objection';
import { EnterpriseLicenseKeyStore } from './EnterpriseLicenseKeyStore';
import { EnterpriseLicense } from './models/EnterpriseLicense.model';

/** Exercises the real system model and SQL mapping without opening a connection. */
describe('EnterpriseLicenseKeyStore', () => {
  const db = knex({
    client: 'mysql2',
    ...knexSnakeCaseMappers({ upperCase: true }),
  });
  const model = EnterpriseLicense.bindKnex(db);
  const store = new EnterpriseLicenseKeyStore(model);

  /** Releases the query builder after the suite. */
  afterAll(async () => {
    await db.destroy();
  });
  afterEach(jest.restoreAllMocks);

  /** The model must retain the credential for persistence without exposing it in JSON. */
  it('reads the installation key and omits it from serialized responses', async () => {
    const license = model.fromDatabaseJson({ id: 1, encryptedKey: 'sealed' });
    const query = model.query().resolve(license);
    jest.spyOn(model, 'query').mockReturnValueOnce(query);
    await expect(store.read()).resolves.toBe('sealed');
    expect(query.toKnexQuery().toSQL().bindings).toEqual([1]);
    expect(license.$toDatabaseJson()).toEqual({
      id: 1,
      encryptedKey: 'sealed',
    });
    expect(license.toJSON()).toEqual({ id: 1 });
  });

  /** The first activation may update only the empty installation slot. */
  it('checks for a null credential in the initial update', async () => {
    const query = model.query().resolve(1);
    jest.spyOn(model, 'query').mockReturnValueOnce(query);
    await expect(store.replace(null, 'sealed')).resolves.toBe(true);
    const { sql, bindings } = query.toKnexQuery().toSQL();
    expect(sql).toContain('update `ENTERPRISE_LICENSE`');
    expect(sql).toContain('`ENCRYPTED_KEY` is null');
    expect(bindings).toEqual(['sealed', 1]);
  });

  /** An intervening activation makes the conditional update affect zero rows. */
  it('compares the old key in the same update and reports a stale write', async () => {
    const query = model.query().resolve(0);
    jest.spyOn(model, 'query').mockReturnValueOnce(query);
    await expect(store.replace('previous', 'next')).resolves.toBe(false);
    const { sql, bindings } = query.toKnexQuery().toSQL();
    expect(sql).toContain('where `ID` = ? and `ENCRYPTED_KEY` = ?');
    expect(bindings).toEqual(['next', 1, 'previous']);
  });
});
