import { createHash, randomBytes } from 'node:crypto';
import { RedisService } from '@liaoliaots/nestjs-redis';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { DeploymentMode } from '@/utils/deployment';
import type {
  AuthorizeWooCommerceDto,
  FinishWooCommerceDto,
  WooCommerceAuthorizationDto,
} from './WooCommerce.dto';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';

const lifetime = 10 * 60;
const callbackPath = '/api/sales-channels/woocommerce/authorize/callback';
const callbackSchema = z.object({
  user_id: z.string().regex(/^[a-f0-9]{64}$/),
  key_id: z.number().int().positive().safe(),
  key_permissions: z.literal('read'),
  consumer_key: z.string().regex(/^ck_[a-f0-9]{40}$/),
  consumer_secret: z.string().regex(/^cs_[a-f0-9]{40}$/),
});

interface Approval {
  owner: string;
  store: AuthorizeWooCommerceDto;
  verifierHash: string;
  credentials?: string;
}

// Compare the exact state the caller checked before accepting a callback or
// consuming an approval. Concurrent requests cannot resurrect an expired flow.
const transition = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  if ARGV[2] then
    redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
  else
    redis.call('DEL', KEYS[1])
  end
  return 1
`;

/** Keeps browser verifiers and opaque callback IDs out of Redis keys and values. */
function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

/** Avoids disclosing whether a callback, verifier or workspace matched a pending flow. */
function invalidApproval() {
  return new BadRequestException(
    'WooCommerce authorization is invalid or expired. Start again from Sales Channels.',
  );
}

/** Restricts the integration to fixed deployment URLs without credentials or tracking parameters. */
function configuredUrl(value: string | undefined) {
  if (!value || /[?#\\\s]/.test(value) || !URL.canParse(value)) return;
  const url = new URL(value);
  if (!url.username && !url.password && url.hostname) return url;
}

@Injectable()
export class WooCommerceAuthorizationService {
  /** Uses shared, expiring state so the callback can arrive on any API replica. */
  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly secrets: WooCommerceCredentialsService,
  ) {}

  /** Derives both destinations from server configuration, never the request host or a client URL. */
  private destinations() {
    const base = configuredUrl(this.config.get<string>('BASE_URL'));
    if (!base || !this.secrets.isConfigured()) return;
    const local =
      this.config.get('NODE_ENV') === 'development' &&
      this.config.get('DEPLOYMENT_MODE') === DeploymentMode.SelfHosted &&
      base.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
    if (base.protocol !== 'https:' && !local) return;
    const root = base.href.replace(/\/+$/, '');
    const callback = configuredUrl(
      this.config.get<string>('WOOCOMMERCE_AUTH_CALLBACK_URL') ||
        root + callbackPath,
    );
    if (callback?.protocol !== 'https:') return;
    return {
      callback_url: callback.href,
      return_url: root + '/sales-channels?woocommerce=return',
    };
  }

  /** Hides native authorization when the deployment only supports manual keys. */
  available() {
    return !!this.destinations();
  }

  /** Creates a read-only store approval and a separate proof held only by the initiating tab. */
  async start(
    store: AuthorizeWooCommerceDto,
    owner: string,
  ): Promise<WooCommerceAuthorizationDto> {
    const destinations = this.destinations();
    if (!destinations) {
      throw new ServiceUnavailableException(
        'Configure the Bigcapital base URL, HTTPS callback and encryption key before connecting WooCommerce.',
      );
    }
    const flowId = randomBytes(32).toString('hex');
    const verifier = randomBytes(32).toString('hex');
    const approval: Approval = { owner, store, verifierHash: digest(verifier) };
    const key = this.key(flowId);
    const saved = await this.redis
      .getOrThrow()
      .set(key, JSON.stringify(approval), 'EX', lifetime, 'NX');
    if (!saved) throw invalidApproval();

    const local = store.storeUrl.startsWith('http://');
    const url = new URL(
      store.storeUrl + (local ? '/index.php' : '/wc-auth/v1/authorize'),
    );
    url.search = new URLSearchParams({
      ...(local && { 'wc-auth-version': '1', 'wc-auth-route': 'authorize' }),
      app_name: 'Bigcapital',
      scope: 'read',
      user_id: flowId,
      ...destinations,
    }).toString();
    return { authorizationUrl: url.href, flowId, verifier };
  }

  /** Namespaces the opaque reference WooCommerce echoes in user_id. */
  private key(flowId: string) {
    return 'sales-channels:woocommerce:approval:' + digest(flowId);
  }

  /** Reads a pending approval without relying on tenant headers in the public callback. */
  private async read(flowId: string) {
    const key = this.key(flowId);
    const raw = await this.redis.getOrThrow().get(key);
    if (!raw) throw invalidApproval();
    const approval: Approval = JSON.parse(raw);
    const context = JSON.stringify([
      key,
      approval.owner,
      approval.store,
      approval.verifierHash,
    ]);
    return { key, raw, approval, context };
  }

  /** Stages one encrypted key pair or removes one flow without extending its lifetime. */
  private async advance(key: string, raw: string, next?: Approval) {
    const args = next ? [raw, JSON.stringify(next)] : [raw];
    const changed = await this.redis
      .getOrThrow()
      .eval(transition, 1, key, ...args);
    if (changed !== 1) throw invalidApproval();
  }

  /** Accepts the server-to-server WooCommerce payload without authorizing a tenant write. */
  async receive(body: unknown) {
    const parsed = callbackSchema.safeParse(body);
    if (!parsed.success) throw invalidApproval();
    const { user_id, consumer_key, consumer_secret } = parsed.data;
    const { key, raw, approval, context } = await this.read(user_id);
    if (approval.credentials) throw invalidApproval();
    const credentials = this.secrets.encrypt(
      {
        consumerKey: consumer_key,
        consumerSecret: consumer_secret,
        signed: true,
      },
      context,
    );
    await this.advance(key, raw, { ...approval, credentials });
  }

  /** Consumes a matching user, workspace and tab once, including an explicit denial. */
  async finish(
    { flowId, verifier, approved }: FinishWooCommerceDto,
    owner: string,
  ) {
    const { key, raw, approval, context } = await this.read(flowId);
    if (
      owner !== approval.owner ||
      digest(verifier) !== approval.verifierHash ||
      (approved && !approval.credentials)
    )
      throw invalidApproval();
    await this.advance(key, raw);
    if (!approved) return;
    return {
      ...approval.store,
      ...this.secrets.decrypt(approval.credentials, context),
    };
  }
}
