import authConfig from './auth';

afterEach(jest.restoreAllMocks);

it.each([
  { env: {}, enabled: false },
  { env: { AUTH_BLOCK_DISPOSABLE_EMAILS: 'false' }, enabled: false },
  { env: { AUTH_BLOCK_DISPOSABLE_EMAILS: 'invalid' }, enabled: false },
  { env: { AUTH_BLOCK_DISPOSABLE_EMAILS: 'true' }, enabled: true },
])(
  'sets auth.blockDisposableEmails to $enabled for $env',
  /**
   * Verifies that only an explicit opt-in activates the domain check.
   */
  ({ env, enabled }) => {
    jest.replaceProperty(process, 'env', env);
    expect(authConfig().blockDisposableEmails).toBe(enabled);
  },
);
