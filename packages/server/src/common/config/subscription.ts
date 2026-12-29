import { registerAs } from '@nestjs/config';

const DEFAULT_FREE_TRANSACTIONS_LIMIT = 15;
// The system database stores usage in an unsigned INT column.
const MAX_FREE_TRANSACTIONS_LIMIT = 4_294_967_295;

/**
 * Reads the per-organization allowance, including an explicit zero to disable free transactions.
 */
function subscriptionConfig() {
  const value = process.env.SUBSCRIPTION_FREE_TRANSACTIONS_LIMIT?.trim() ?? '';
  const limit = Number(value);

  return {
    freeTransactionsLimit:
      /^\d+$/.test(value) && limit <= MAX_FREE_TRANSACTIONS_LIMIT
        ? limit
        : DEFAULT_FREE_TRANSACTIONS_LIMIT,
  };
}

export default registerAs('subscription', subscriptionConfig);
