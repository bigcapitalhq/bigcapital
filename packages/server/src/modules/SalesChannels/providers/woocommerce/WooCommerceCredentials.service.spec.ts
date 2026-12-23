import { ConfigService } from '@nestjs/config';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';

const credentials = { consumerKey: 'ck_private', consumerSecret: 'cs_private' };
const key = Buffer.alloc(32, 17).toString('base64');
const context = 'workspace1:https://store.example';

/** Creates a service with an isolated key for a single test. */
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
      /** Attempts to open invalid or misdirected credentials. */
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
      /** Tries sealing with an invalid deployment configuration. */
      () => vault.encrypt(credentials, context),
    ).toThrow('SALES_CHANNELS_ENCRYPTION_KEY');
  }
});
