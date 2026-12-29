import { registerAs } from '@nestjs/config';
import { DeploymentMode } from '@/utils/deployment';

/**
 * Recognizes the server's dev script when Nest watch runs without an explicit NODE_ENV.
 */
function isSelfHostedDevelopment(env: NodeJS.ProcessEnv) {
  const watch =
    env.npm_package_name === '@bigcapital/server' &&
    env.npm_lifecycle_event === 'dev';
  return (
    (env.DEPLOYMENT_MODE === DeploymentMode.SelfHosted ||
      env.DEPLOYMENT_MODE === undefined) &&
    (env.NODE_ENV === 'development' || (!env.NODE_ENV && watch))
  );
}

/**
 * Loads WooCommerce delivery, credential, local development and worker settings.
 */
function wooCommerceConfig(env: NodeJS.ProcessEnv = process.env) {
  return {
    baseUrl: env.BASE_URL,
    authCallbackUrl: env.WOOCOMMERCE_AUTH_CALLBACK_URL,
    webhookUrl: env.WOOCOMMERCE_WEBHOOK_URL,
    encryptionKey: env.SALES_CHANNELS_ENCRYPTION_KEY,
    selfHostedDevelopment: isSelfHostedDevelopment(env),
    localStoreUrls: env.WOOCOMMERCE_LOCAL_STORE_URLS?.trim(),
    workersEnabled: env.NODE_ENV !== 'test' && env.JEST_WORKER_ID === undefined,
  };
}

export default registerAs('woocommerce', wooCommerceConfig);
