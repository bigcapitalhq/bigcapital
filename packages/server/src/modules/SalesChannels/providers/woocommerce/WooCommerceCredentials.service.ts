import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { WooCommerceCredentials } from './WooCommerce.types';

const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 'v1';

@Injectable()
export class WooCommerceCredentialsService {
  /** Reads the deployment key used to protect store credentials. */
  constructor(private readonly config: ConfigService) {}

  /** Reports whether this installation has a valid dedicated encryption key. */
  isConfigured(): boolean {
    const value = this.config.get<string>('SALES_CHANNELS_ENCRYPTION_KEY');
    return (
      !!value &&
      /^[A-Za-z0-9+/]{43}=$/.test(value) &&
      Buffer.from(value, 'base64').toString('base64') === value
    );
  }

  /** Rejects unconfigured installations without falling back to unrelated keys. */
  private key(): Buffer {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Configure SALES_CHANNELS_ENCRYPTION_KEY with 32 random bytes encoded as base64.',
      );
    }
    return Buffer.from(
      this.config.get<string>('SALES_CHANNELS_ENCRYPTION_KEY'),
      'base64',
    );
  }

  /** Seals the consumer pair with its signing mode and authenticates the caller's workspace and store identity. */
  encrypt(
    { consumerKey, consumerSecret, signed }: WooCommerceCredentials,
    context: string,
  ): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([
      cipher.update(
        JSON.stringify({ consumerKey, consumerSecret, signed }),
        'utf8',
      ),
      cipher.final(),
    ]);
    const envelope = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    return VERSION + ':' + envelope.toString('base64url');
  }

  /** Opens a versioned envelope exclusively in its original workspace and store. */
  decrypt(value: string, context: string): WooCommerceCredentials {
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
      return JSON.parse(plaintext.toString('utf8'));
    } catch {
      throw new ServiceUnavailableException(
        'WooCommerce credentials could not be read. Check the encryption key or reconnect the store.',
      );
    }
  }
}
