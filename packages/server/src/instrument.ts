/**
 * New Relic Node.js agent bootstrap.
 *
 * Keep this module as the first import in `main.ts`: the agent hooks require()
 * to instrument express, mysql, ioredis and @nestjs/core as they load, so
 * anything that loads before it is invisible in New Relic.
 */
import { existsSync, readFileSync } from 'fs';
import { parse } from 'dotenv';
import { ENV_FILE_PATHS } from './common/config/env';

// ConfigModule loads these files later (when AppModule is evaluated), but the
// agent reads process.env at require time. Copy only the agent's own settings;
// real environment variables (compose env_file, k8s) still win, and the first
// file in ENV_FILE_PATHS wins, matching @nestjs/config.
for (const envPath of ENV_FILE_PATHS) {
  if (!existsSync(envPath)) {
    continue;
  }
  for (const [key, value] of Object.entries(parse(readFileSync(envPath)))) {
    if (key.startsWith('NEW_RELIC_') && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

const enabled =
  Boolean(process.env.NEW_RELIC_LICENSE_KEY) &&
  process.env.NEW_RELIC_ENABLED?.toLowerCase() !== 'false';

if (enabled) {
  process.env.NEW_RELIC_APP_NAME ||= 'bigcapital-server';
  process.env.NEW_RELIC_NO_CONFIG_FILE ||= 'true';
  // Default is a `newrelic_agent.log` file next to the cwd, which is not
  // writable by the non-root user in the container image.
  process.env.NEW_RELIC_LOG ||= 'stdout';
  // Docker HEALTHCHECK pings this every 30s; keep the agent's socket.io default
  // rule as well.
  process.env.NEW_RELIC_IGNORING_RULES ||=
    '^/socket.io/.*/xhr-polling/,^/api/system_db';
  require('newrelic');
}
