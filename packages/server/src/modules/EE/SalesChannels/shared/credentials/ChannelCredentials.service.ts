import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import type { SalesChannelProvider } from '@/modules/SalesChannels/ChannelIdentifiers';

const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 'v1';

/** The connector supplies its identity and permits a fallback only for a local development deployment. */
export interface ChannelCredentialSettings {
  readonly provider: SalesChannelProvider;
  readonly name: string;
  readonly encryptionKey?: string;
  readonly developmentSecret?: string;
}

@Injectable()
export class ChannelCredentialsService {
  /**
   * Derives an isolated key from the existing app secret only for loopback development without a dedicated key.
   */
  private configuredKey(
    settings: ChannelCredentialSettings,
  ): Buffer | undefined {
    const value = settings.encryptionKey;
    if (value) {
      if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) return;
      const key = Buffer.from(value, 'base64');
      if (key.toString('base64') === value) return key;
      return;
    }
    const secret = settings.developmentSecret;
    if (secret) {
      return Buffer.from(
        hkdfSync(
          'sha256',
          secret,
          '',
          `bigcapital:${settings.provider}:development:v1`,
          32,
        ),
      );
    }
  }

  /**
   * Reports whether this installation can encrypt and reopen credentials.
   */
  isConfigured(settings: ChannelCredentialSettings): boolean {
    return !!this.configuredKey(settings);
  }

  /**
   * Rejects unconfigured installations and invalid explicit keys.
   */
  private key(settings: ChannelCredentialSettings): Buffer {
    const key = this.configuredKey(settings);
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
  storeContext(
    provider: SalesChannelProvider,
    organizationId: string,
    url: string,
  ) {
    return JSON.stringify([organizationId, provider, url]);
  }

  /**
   * Issues a randomized, authenticated workspace reference without exposing its identifier.
   */
  webhookRoute(
    settings: ChannelCredentialSettings,
    organizationId: string,
  ): string {
    return this.seal(
      settings,
      organizationId,
      settings.provider + ':webhook-route',
    ).slice(VERSION.length + 1);
  }

  /**
   * Accepts only opaque callback references issued for webhook routing.
   */
  webhookOrganization(
    settings: ChannelCredentialSettings,
    route: string,
  ): string | undefined {
    if (!/^[A-Za-z0-9_-]{38,256}$/.test(route)) return;
    try {
      return this.open(
        settings,
        VERSION + ':' + route,
        settings.provider + ':webhook-route',
      );
    } catch {
      return;
    }
  }

  /**
   * Encrypts one value for its authenticated purpose using a fresh IV.
   */
  seal(
    settings: ChannelCredentialSettings,
    value: string,
    context: string,
  ): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key(settings), iv);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    const envelope = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    return VERSION + ':' + envelope.toString('base64url');
  }

  /**
   * Authenticates the envelope and associated context before releasing plaintext.
   */
  open(
    settings: ChannelCredentialSettings,
    value: string,
    context: string,
  ): string {
    const key = this.key(settings);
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
        `${settings.name} credentials could not be read. Check the encryption key or reconnect the store.`,
      );
    }
  }
}
