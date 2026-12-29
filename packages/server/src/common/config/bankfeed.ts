import { registerAs } from '@nestjs/config';
import { isPlaidConfigured } from './plaid';

/**
 * Enables bank feeds by default when Plaid credentials are configured.
 */
export default registerAs('bankfeed', () => ({
  enabled: isPlaidConfigured(),
}));
