import wooCommerceConfig from '@/common/config/woocommerce';
import { channelProviderId } from '@/modules/SalesChannels/ChannelIdentifiers';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { ChannelCredentialsService } from '../../shared/credentials/ChannelCredentials.service';
import { wooCommerceProvider } from '../WooCommerceRules';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';

const credentials = { consumerKey: 'ck_private', consumerSecret: 'cs_private' };
const key = Buffer.alloc(32, 17).toString('base64');
const context = 'workspace1:https://store.example';

/**
 * Creates a service with an isolated key for a single test.
 */
function service(value: string) {
  const config = wooCommerceConfig({ SALES_CHANNELS_ENCRYPTION_KEY: value });
  return new WooCommerceCredentialsService(
    config,
    { secret: undefined },
    new ChannelCredentialsService(),
  );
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

/** Read an existing signed installation and opaque route issued before the shared service existed. */
it('opens WooCommerce v1 credentials and webhook routes without reconnecting', () => {
  const vault = service(key);
  const route = 'JPqJUtyki3QG-JHPm5E8Zf4c-kTFfDm6kU_4z7-GzBpvzNBLnTU';
  const store = Object.assign(new SalesChannel(), {
    provider: wooCommerceProvider.id,
    storeUrl: 'https://store.example',
    credentials:
      'v1:h2tSjq9dT8SCHnAUqkap9VWj-iJZk7KcG3M66qlrutZn-3p_hOgmfBaiwp7F0-gJNLYD8RTEjpOEpECG0umxbAGOvgYN-y_fB586xSXtCACbrLWwumqghsuvgjkaG6sTnXdTBZMNA2DUacAh50UPqAk-MNs_2E5fNrOg-OvQRH3eCbFKSZkbyuiZMIzLbaSESOSfLOKmZZpzx8BhN95F7RdzF-wrJWLsz_YSfTWnqjfXkuDcR6AQSi4O-DnXKRiYhG8cwE2Vd5gD6AjeQ9gVd0hALrDN7mZXx4pjcptxkpSSEquxq5yK59UbsymEq7jVAVh5vRVW_qY4mjpJ4hPwfZmrCiJD7E37uGsgmR9KrJSaOVX-',
  });
  expect(vault.webhookOrganization(route)).toBe('workspace1');
  expect(vault.decryptStore(store, 'workspace1')).toEqual({
    ...credentials,
    signed: true,
    webhooks: {
      deliveryUrl: 'https://books.example/hooks/' + route,
      secret: 'test-only',
      ids: { 'order.created': 22, 'order.updated': 23 },
    },
  });
  Object.assign(store, { provider: channelProviderId('test-store') });
  expect(
    /** Reusing an encrypted payload cannot change the connector that owns it. */
    () => vault.decryptStore(store, 'workspace1'),
  ).toThrow('another sales channel');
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
  const settings: Record<string, string> = {
    APP_JWT_SECRET: 'test-only-secret',
    BASE_URL: 'http://localhost:4000',
    NODE_ENV: 'development',
    DEPLOYMENT_MODE: 'SELF_HOSTED',
    SALES_CHANNELS_ENCRYPTION_KEY: '',
  };
  /**
   * Keep production and development settings isolated from the host process.
   */
  function vault(overrides: NodeJS.ProcessEnv = {}) {
    const env = { ...settings, ...overrides };
    return new WooCommerceCredentialsService(
      wooCommerceConfig(env),
      {
        secret: env.APP_JWT_SECRET,
      },
      new ChannelCredentialsService(),
    );
  }
  // Keep the original provider-specific key derivation for existing loopback stores.
  expect(
    vault().decrypt(
      'v1:i72AB21DvZWoGowe72vbutxLFGv5JNIeo_8Ik6AkuoSF-efGlGpOB27L_9LOJLrupwMZwEZAJwk-GwkUKNB5Fz458Lju0RPiilwRiZ2VHwqaa45NBs4',
      vault().storeContext('workspace1', 'https://store.example'),
    ),
  ).toEqual(credentials);
  const sealed = vault().encrypt(credentials, context);
  expect(vault().decrypt(sealed, context)).toEqual(credentials);
  for (const overrides of [
    { APP_JWT_SECRET: '' },
    { BASE_URL: 'https://books.example' },
    { NODE_ENV: 'production' },
    { DEPLOYMENT_MODE: 'CLOUD' },
    { SALES_CHANNELS_ENCRYPTION_KEY: 'malformed' },
  ]) {
    expect(vault(overrides).isConfigured()).toBe(false);
  }
  const dedicated = vault({ SALES_CHANNELS_ENCRYPTION_KEY: key });
  expect(
    service(key).decrypt(dedicated.encrypt(credentials, context), context),
  ).toEqual(credentials);
});
