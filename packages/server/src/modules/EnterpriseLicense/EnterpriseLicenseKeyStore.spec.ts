import knex from 'knex';
import { knexSnakeCaseMappers, UniqueViolationError } from 'objection';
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
    const license = model.fromDatabaseJson({
      id: 42,
      slug: 'primary',
      encryptedKey: 'sealed',
    });
    const query = model.query().resolve(license);
    jest.spyOn(model, 'query').mockReturnValueOnce(query);
    await expect(store.read()).resolves.toBe('sealed');
    const { sql, bindings } = query.toKnexQuery().toSQL();
    expect(sql).toContain('where `SLUG` = ?');
    expect(bindings).toEqual(['primary']);
    expect(license.$toDatabaseJson()).toEqual({
      id: 42,
      slug: 'primary',
      encryptedKey: 'sealed',
    });
    expect(license.toJSON()).toEqual({ id: 42, slug: 'primary' });
  });

  /** A fresh installation has no row until a key is accepted. */
  it('reads an empty table as unlicensed', async () => {
    jest.spyOn(model, 'query').mockReturnValueOnce(model.query().resolve([]));
    await expect(store.read()).resolves.toBeNull();
  });

  /** The first activation creates the primary row without a fixed numeric ID. */
  it('inserts a primary credential on first activation', async () => {
    // An insert result with a generated ID would mutate the model before SQL inspection.
    const query = model.query().resolve([]);
    jest.spyOn(model, 'query').mockReturnValueOnce(query);
    await expect(store.replace(null, 'sealed')).resolves.toBe(true);
    const { sql, bindings } = query.toKnexQuery().toSQL();
    expect(sql).toContain(
      'insert into `ENTERPRISE_LICENSE` (`ENCRYPTED_KEY`, `SLUG`)',
    );
    expect(bindings).toEqual(['sealed', 'primary']);
  });

  /** Only a duplicate slug should trigger the service's concurrent activation check. */
  it('distinguishes competing inserts from storage failures', async () => {
    const conflict = Object.create(UniqueViolationError.prototype);
    const duplicate = model.query().reject(conflict);
    const failure = model.query().reject(new Error('unavailable'));
    jest
      .spyOn(model, 'query')
      .mockReturnValueOnce(duplicate)
      .mockReturnValueOnce(failure);
    await expect(store.replace(null, 'sealed')).resolves.toBe(false);
    await expect(store.replace(null, 'sealed')).rejects.toThrow('unavailable');
  });

  /** Revocation cannot delete a replacement credential or a different slug. */
  it('restricts deletion to the verified primary key', async () => {
    const query = model.query().resolve(1);
    jest.spyOn(model, 'query').mockReturnValueOnce(query);
    await expect(store.remove('verified')).resolves.toBe(true);
    const { sql, bindings } = query.toKnexQuery().toSQL();
    expect(sql).toContain('delete from `ENTERPRISE_LICENSE`');
    expect(sql).toContain('where `SLUG` = ? and `ENCRYPTED_KEY` = ?');
    expect(bindings).toEqual(['primary', 'verified']);
  });

  /** An intervening activation makes the conditional update affect zero rows. */
  it('compares the old key in the same update and reports a stale write', async () => {
    const query = model.query().resolve(0);
    jest.spyOn(model, 'query').mockReturnValueOnce(query);
    await expect(store.replace('previous', 'next')).resolves.toBe(false);
    const { sql, bindings } = query.toKnexQuery().toSQL();
    expect(sql).toContain('where `SLUG` = ? and `ENCRYPTED_KEY` = ?');
    expect(bindings).toEqual(['next', 'primary', 'previous']);
  });
});
