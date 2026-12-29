import { channelProviderId } from '@/modules/SalesChannels/ChannelIdentifiers';
import { ChannelCredentialsService } from './ChannelCredentials.service';

/** The same organization and URL can use distinct providers with one deployment key. */
it('isolates provider credentials and routes even when the deployment key is shared', () => {
  const vault = new ChannelCredentialsService();
  const first = {
    provider: channelProviderId('test-store'),
    name: 'Test',
    encryptionKey: Buffer.alloc(32, 17).toString('base64'),
  };
  const second = { ...first, provider: channelProviderId('another-store') };
  const org = 'workspace1';
  const url = 'https://store.example';
  const context = vault.storeContext(first.provider, org, url);
  const value = vault.seal(first, 'test-token', context);
  const route = vault.webhookRoute(first, org);
  expect(vault.open(first, value, context)).toBe('test-token');
  expect(vault.webhookOrganization(first, route)).toBe(org);
  expect(vault.webhookOrganization(second, route)).toBeUndefined();
  expect(
    /** Require the provider as well as the workspace and URL to match. */
    () =>
      vault.open(second, value, vault.storeContext(second.provider, org, url)),
  ).toThrow('could not be read');
});
