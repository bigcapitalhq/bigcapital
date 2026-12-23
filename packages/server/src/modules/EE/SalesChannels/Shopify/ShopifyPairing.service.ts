import { createHash, randomInt, randomUUID } from 'node:crypto';
import { RedisService } from '@liaoliaots/nestjs-redis';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { ChannelCredentialVault } from '@/modules/SalesChannels/ChannelCredentialVault';
import { ShopifyInstallation } from './ShopifyInstallation';
import { ShopifyApi, type ShopifyGrant } from './ShopifyApi';

interface Pairing {
  organization: string;
  tenantId: number;
  userId: number;
  workspace: string;
  version: number;
  previousShopId?: string;
  owner?: { shop: string; shopId: string; user: string };
  sealed?: string;
  generation: string;
}

const lifetimeSeconds = 600;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const transition = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  if ARGV[2] then redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
  else redis.call('DEL', KEYS[1]) end
  return 1
`;

/** Prevents the short pairing code from appearing in Redis keys or telemetry. */
function key(code: string) {
  return (
    'sales-channels:shopify:pair:' +
    createHash('sha256').update(code).digest('hex')
  );
}

/** Keeps expired, consumed and mismatched codes indistinguishable. */
function invalidPairing() {
  return new BadRequestException(
    'Shopify pairing is invalid or expired. Start again in Sales Channels.',
  );
}

/** Scopes each temporary grant to the initiating workspace, user and verified shop. */
function context(flow: Pairing) {
  return JSON.stringify([
    'shopify-pair',
    flow.generation,
    flow.organization,
    flow.userId,
    flow.owner,
  ]);
}

@Injectable()
export class ShopifyPairingService {
  /** Coordinates the two separately authenticated sessions through shared expiring storage. */
  constructor(
    private readonly redis: RedisService,
    private readonly api: ShopifyApi,
    private readonly vault: ChannelCredentialVault,
  ) {}

  /** Issues a code containing forty random bits for a single administrator and settings revision. */
  async start(settings: Omit<Pairing, 'generation' | 'owner' | 'sealed'>) {
    let code = '';
    for (let i = 0; i < 8; i++) code += alphabet[randomInt(alphabet.length)];
    const flow: Pairing = { ...settings, generation: randomUUID() };
    const saved = await this.redis
      .getOrThrow()
      .set(key(code), JSON.stringify(flow), 'EX', lifetimeSeconds, 'NX');
    if (!saved) throw invalidPairing();
    return { code };
  }

  /** Reads a flow and allows only one transition from that exact state. */
  private async read(code: string) {
    if (!/^[A-Z0-9]{8}$/.test(code)) throw invalidPairing();
    const redis = this.redis.getOrThrow();
    const raw = await redis.get(key(code));
    if (!raw) throw invalidPairing();
    const flow: Pairing = JSON.parse(raw);
    /** Advances the handshake without extending its original expiration. */
    async function advance(next?: Pairing) {
      const args = next ? [raw, JSON.stringify(next)] : [raw];
      if ((await redis.eval(transition, 1, key(code), ...args)) !== 1)
        throw invalidPairing();
    }
    return { flow, advance };
  }

  /** Checks the store owner before revealing the receiving workspace for explicit confirmation. */
  async inspect(code: string, authorization: string) {
    const { shop, bearer, user } = await this.api.authenticate(authorization);
    const { flow, advance } = await this.read(code);
    if (flow.sealed) throw invalidPairing();
    const shopId = await this.api.owner(shop, bearer);
    if (
      (flow.previousShopId && flow.previousShopId !== shopId) ||
      (flow.owner && (flow.owner.shopId !== shopId || flow.owner.user !== user))
    )
      throw invalidPairing();
    await advance({ ...flow, owner: { shop, shopId, user } });
    return { workspace: flow.workspace, organization: flow.organization, shop };
  }

  /** Prevents a second pending grant from retiring this shop's token during confirmation. */
  private lockKey(shopId: string) {
    return 'sales-channels:shopify:exchange:' + shopId;
  }

  /** Acquires a rotating grant only after the verified owner confirms the target workspace. */
  async approve(code: string, authorization: string) {
    const { shop, bearer, user } = await this.api.authenticate(authorization);
    const { flow, advance } = await this.read(code);
    if (flow.sealed || flow.owner?.shop !== shop || flow.owner.user !== user)
      throw invalidPairing();
    const shopId = flow.owner.shopId;
    const redis = this.redis.getOrThrow();
    if (
      !(await redis.set(
        this.lockKey(shopId),
        flow.generation,
        'EX',
        lifetimeSeconds,
        'NX',
      ))
    )
      throw new ConflictException(
        'Another Shopify approval is pending. Finish it or wait ten minutes.',
      );
    try {
      const existing = await ShopifyInstallation.query().findOne({ shopId });
      // A second offline exchange can retire the active refresh token even if pairing is abandoned.
      if (existing)
        throw new ConflictException(
          'Disconnect this shop from its current workspace first.',
        );
      if ((await this.api.owner(shop, bearer)) !== shopId)
        throw invalidPairing();
      const grant = await this.api.authorize(shop, bearer);
      await advance({ ...flow, sealed: this.vault.seal(grant, context(flow)) });
    } catch (error) {
      await this.release(shopId, flow.generation);
      throw error;
    }
  }

  /** Releases only the lock owned by the completed or rejected handshake. */
  async release(shopId: string, generation: string) {
    await this.redis
      .getOrThrow()
      .eval(transition, 1, this.lockKey(shopId), generation);
  }

  /** Verifies the initiating principal before revealing or consuming an approval. */
  async approved(
    code: string,
    expected: Pick<Pairing, 'organization' | 'version' | 'userId'>,
  ) {
    const { flow, advance } = await this.read(code);
    if (
      flow.userId !== expected.userId ||
      flow.organization !== expected.organization ||
      flow.version !== expected.version
    )
      throw invalidPairing();
    if (!flow.owner || !flow.sealed)
      throw new BadRequestException(
        'Approve this code in Shopify before continuing.',
      );
    const { shop, shopId } = flow.owner;
    const { generation, tenantId } = flow;
    const grant = this.vault.open(flow.sealed, context(flow)) as ShopifyGrant;
    return { shop, shopId, generation, tenantId, grant, consume: advance };
  }
}
