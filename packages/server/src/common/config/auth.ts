import { registerAs } from '@nestjs/config';
import { parseBoolean } from '@/utils/parse-boolean';

export default registerAs('auth', () => ({
  blockDisposableEmails: parseBoolean(
    process.env.AUTH_BLOCK_DISPOSABLE_EMAILS,
    false,
  ),
  resetPasswordSeconds: parseInt(
    process.env.RESET_PASSWORD_SECONDS ?? '3600',
    10,
  ),
}));
