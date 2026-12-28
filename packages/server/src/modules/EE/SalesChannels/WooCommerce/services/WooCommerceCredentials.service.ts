import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import jwtConfig from '@/common/config/jwt';
import wooCommerceConfig from '@/common/config/woocommerce';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { localWebapp } from '../client/WooCommerce.local';
import type { WooCommerceCredentials } from '../types/WooCommerce.types';

const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 'v1';
const ROUTE_CONTEXT = 'woocommerce:webhook-route';

@Injectable()
export class WooCommerceCredentialsService {
  /**
   * Reads the deployment key used to protect store credentials.
   */
  constructor(
    @Inject(wooCommerceConfig.KEY)
    private readonly config: ConfigType<typeof wooCommerceConfig>,
    @Inject(jwtConfig.KEY)
    private readonly jwt: ConfigType<typeof jwtConfig>,
  ) {}

  /**
   * Derives an isolated key from the existing app secret only for loopback development without a dedicated key.
   */
  private configuredKey(): Buffer | undefined {
    const value = this.config.encryptionKey;
    if (value) {
      if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) return;
      const key = Buffer.from(value, 'base64');
      if (key.toString('base64') === value) return key;
      return;
    }
    if (!localWebapp(this.config)) return;
    const secret = this.jwt.secret;
    if (secret) {
      return Buffer.from(
        hkdfSync(
          'sha256',
          secret,
          '',
          'bigcapital:woocommerce:development:v1',
          32,
        ),
      );
    }
  }

  /**
   * Reports whether this installation can encrypt and reopen credentials.
   */
  isConfigured(): boolean {
    return !!this.configuredKey();
  }

  /**
   * Rejects unconfigured installations and invalid explicit keys.
   */
  private key(): Buffer {
    const key = this.configuredKey();
    if (!key) {
      throw new ServiceUnavailableException(
        'Configure SALES_CHANNELS_ENCRYPTION_KEY with 32 random bytes encoded as base64.',
      );
    }
    return key;
  }

  /**
   * Authenticates the tenant and store identity together with the encrypted keys.
   */
  storeContext(organizationId: string, url: string) {
    return JSON.stringify([organizationId, 'woocommerce', url]);
  }

  /**
   * Opens only the credential envelope issued to this organization and store.
   */
  decryptStore(store: SalesChannel, organizationId: string) {
    return this.decrypt(
      store.credentials,
      this.storeContext(organizationId, store.storeUrl),
    );
  }

  /**
   * Issues a randomized, authenticated workspace reference without exposing its identifier.
   */
  webhookRoute(organizationId: string): string {
    return this.seal(organizationId, ROUTE_CONTEXT).slice(VERSION.length + 1);
  }

  /**
   * Accepts only opaque callback references issued for webhook routing.
   */
  webhookOrganization(route: string): string | undefined {
    if (!/^[A-Za-z0-9_-]{38,256}$/.test(route)) return;
    try {
      return this.open(VERSION + ':' + route, ROUTE_CONTEXT);
    } catch {
      return;
    }
  }

  /**
   * Seals the consumer pair with its signing mode and hooks under the workspace and store identity.
   */
  encrypt(
    { consumerKey, consumerSecret, signed, webhooks }: WooCommerceCredentials,
    context: string,
  ): string {
    return this.seal(
      JSON.stringify({ consumerKey, consumerSecret, signed, webhooks }),
      context,
    );
  }

  /**
   * Encrypts one value for its authenticated purpose using a fresh IV.
   */
  private seal(value: string, context: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    const envelope = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    return VERSION + ':' + envelope.toString('base64url');
  }

  /**
   * Opens a versioned envelope exclusively in its original workspace and store.
   */
  decrypt(value: string, context: string): WooCommerceCredentials {
    return JSON.parse(this.open(value, context));
  }

  /**
   * Authenticates the envelope and associated context before releasing plaintext.
   */
  private open(value: string, context: string): string {
    const key = this.key();
    try {
      const [version, encoded] = value.split(':');
      const envelope = Buffer.from(encoded, 'base64url');
      if (
        version !== VERSION ||
        envelope.toString('base64url') !== value.slice(VERSION.length + 1)
      ) {
        throw new Error('Invalid envelope.');
      }
      const decipher = createDecipheriv(
        'aes-256-gcm',
        key,
        envelope.subarray(0, IV_BYTES),
        { authTagLength: TAG_BYTES },
      );
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(envelope.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      const plaintext = Buffer.concat([
        decipher.update(envelope.subarray(IV_BYTES + TAG_BYTES)),
        decipher.final(),
      ]);
      return plaintext.toString('utf8');
    } catch {
      throw new ServiceUnavailableException(
        'WooCommerce credentials could not be read. Check the encryption key or reconnect the store.',
      );
    }
  }
}
