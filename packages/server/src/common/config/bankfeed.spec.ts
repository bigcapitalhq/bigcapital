import bankfeedConfig from './bankfeed';

afterEach(jest.restoreAllMocks);

it.each([
  { env: { PLAID_CLIENT_ID: 'id', PLAID_SECRET: 'secret' }, enabled: true },
  { env: { PLAID_CLIENT_ID: 'id' }, enabled: false },
  { env: { PLAID_SECRET: 'secret' }, enabled: false },
  { env: { PLAID_CLIENT_ID: '', PLAID_SECRET: 'secret' }, enabled: false },
  { env: { PLAID_CLIENT_ID: 'id', PLAID_SECRET: '   ' }, enabled: false },
  { env: { PLAID_ENV: 'sandbox', PLAID_COUNTRY_CODES: 'US' }, enabled: false },
])(
  'sets bankfeed.enabled to $enabled for $env',
  /**
   * Checks the bank feed default independently of local Plaid settings.
   */
  ({ env, enabled }) => {
    jest.replaceProperty(process, 'env', env);

    expect(bankfeedConfig().enabled).toBe(enabled);
  },
);
