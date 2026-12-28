import { registerAs } from '@nestjs/config';

/**
 * Reads the application URL.
 */
function appConfig() {
  return {
    baseUrl: process.env.BASE_URL,
  };
}

export default registerAs('app', appConfig);
