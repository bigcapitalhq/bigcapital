import subscriptionConfig from './subscription';

afterEach(jest.restoreAllMocks);

it.each([
  [undefined, 15],
  ['', 15],
  ['  ', 15],
  ['-1', 15],
  ['2.5', 15],
  ['10abc', 15],
  ['1e3', 15],
  ['4294967296', 15],
  ['4294967295', 4_294_967_295],
  [' 25 ', 25],
  ['0', 0],
] as const)(
  'reads SUBSCRIPTION_FREE_TRANSACTIONS_LIMIT=%j as %i',
  /**
   * Isolates the subscription configuration from the local environment.
   */
  (value, expected) => {
    jest.replaceProperty(process, 'env', {
      SUBSCRIPTION_FREE_TRANSACTIONS_LIMIT: value,
    });
    expect(subscriptionConfig().freeTransactionsLimit).toBe(expected);
  },
);
