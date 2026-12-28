import { ConfigService } from '@nestjs/config';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';

const credentials = { consumerKey: 'ck_private', consumerSecret: 'cs_private' };
const key = Buffer.alloc(32, 17).toString('base64');
const context = 'workspace1:https://store.example';

/**
 * Creates a service with an isolated key for a single test.
 */
function service(value: string) {
  const config = new ConfigService();
  jest.spyOn(config, 'get').mockReturnValue(value);
  return new WooCommerceCredentialsService(config);
}

/** Verifies credentials round-trip without exposing plaintext. */
it('seals the pair with a fresh IV and omits unrelated fields', () => {
  const vault = service(key);
  const input = { ...credentials, other: 'ignored' };
  const sealed = vault.encrypt(input, context);
  expect(sealed).toMatch(/^v1:/);
  expect(sealed).not.toContain('private');
  expect(sealed).not.toEqual(vault.encrypt(input, context));
  expect(vault.decrypt(sealed, context)).toEqual(credentials);
});

/** Checks authenticated scope, version and integrity. */
it('rejects altered ciphertext and cross-workspace or cross-store use', () => {
  const vault = service(key);
  const sealed = vault.encrypt(credentials, context);
  for (const [value, identity] of [
    [sealed, 'workspace2:https://store.example'],
    [sealed, 'workspace1:https://other.example'],
    [sealed.replace('v1:', 'v2:'), context],
    [sealed.slice(0, -4), context],
    [sealed + ':tampered', context],
  ]) {
    expect(
      /**
       * Attempts to open invalid or misdirected credentials.
       */
      () => vault.decrypt(value, identity),
    ).toThrow('could not be read');
  }
});

/** Disallows missing, short or malformed keys. */
it('requires canonical base64 for a dedicated 32-byte key', () => {
  for (const invalid of [
    '',
    'invalid',
    key + '!',
    Buffer.alloc(30).toString('base64'),
  ]) {
    const vault = service(invalid);
    expect(vault.isConfigured()).toBe(false);
    expect(
      /**
       * Tries sealing with an invalid deployment configuration.
       */
      () => vault.encrypt(credentials, context),
    ).toThrow('SALES_CHANNELS_ENCRYPTION_KEY');
  }
});

/** Verifies that only fresh routing envelopes can select the callback's workspace. */
it('rejects tampered routes and credentials used as routes', () => {
  const vault = service(key);
  const route = vault.webhookRoute('workspace1');
  expect(route).not.toContain('workspace1');
  expect(vault.webhookOrganization(route)).toBe('workspace1');
  expect(vault.webhookRoute('workspace1')).not.toBe(route);
  expect(vault.webhookOrganization(route.slice(0, -4))).toBeUndefined();
  expect(
    vault.webhookOrganization(vault.encrypt(credentials, context).slice(3)),
  ).toBeUndefined();
  expect(vault.webhookOrganization('workspace1')).toBeUndefined();
});

/** Restricts the stable development key to a self-hosted loopback instance with no explicit key. */
it('uses the existing application secret only for local development', () => {
  const config = new ConfigService();
  const settings: Record<string, string> = {
    APP_JWT_SECRET: 'test-only-secret',
    BASE_URL: 'http://localhost:4000',
    NODE_ENV: 'development',
    DEPLOYMENT_MODE: 'SELF_HOSTED',
    SALES_CHANNELS_ENCRYPTION_KEY: '',
  };
  jest.spyOn(config, 'get').mockImplementation(
    /**
     * Keep production and development settings isolated from the host process.
     */
    (name: string) => settings[name],
  );
  const vault = new WooCommerceCredentialsService(config);
  const sealed = vault.encrypt(credentials, context);
  expect(
    new WooCommerceCredentialsService(config).decrypt(sealed, context),
  ).toEqual(credentials);
  for (const [name, value] of Object.entries({
    APP_JWT_SECRET: '',
    BASE_URL: 'https://books.example',
    NODE_ENV: 'production',
    DEPLOYMENT_MODE: 'CLOUD',
    SALES_CHANNELS_ENCRYPTION_KEY: 'malformed',
  })) {
    const previous = settings[name];
    settings[name] = value;
    expect(vault.isConfigured()).toBe(false);
    settings[name] = previous;
  }
  settings.SALES_CHANNELS_ENCRYPTION_KEY = key;
  expect(
    service(key).decrypt(vault.encrypt(credentials, context), context),
  ).toEqual(credentials);
});
