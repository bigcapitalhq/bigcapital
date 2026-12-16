import { registerAs } from '@nestjs/config';

/** Reads the application URL and optional Enterprise license validation endpoint. */
function appConfig() {
  return {
    baseUrl: process.env.BASE_URL,
    licenseServerUrl: process.env.LICENSE_SERVER_URL?.trim(),
  };
}

export default registerAs('app', appConfig);
