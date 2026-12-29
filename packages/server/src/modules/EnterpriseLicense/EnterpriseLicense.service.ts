import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hkdfSync } from 'node:crypto';
import { compactDecrypt, CompactEncrypt } from 'jose';
import { isCloudDeployment, isSelfHostedDeployment } from '@/utils/deployment';
import { EnterpriseLicenseClient } from './EnterpriseLicenseClient';
import { EnterpriseLicenseKeyStore } from './EnterpriseLicenseKeyStore';
import { EnterpriseLicenseStatus } from './EnterpriseLicenseStatus';

@Injectable()
export class EnterpriseLicenseService {
  private readonly logger = new Logger(EnterpriseLicenseService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly keys: EnterpriseLicenseKeyStore,
    private readonly client: EnterpriseLicenseClient,
    private readonly status: EnterpriseLicenseStatus,
  ) {}

  /**
   * Returns the server's in-memory status without reading tenant settings.
   */
  isActive(): boolean {
    return isSelfHostedDeployment() && this.status.isActive();
  }

  /**
   * Cloud plans and licensed installations can configure Enterprise features.
   */
  hasAccess(): boolean {
    return isCloudDeployment() || this.isActive();
  }

  /**
   * Saves only an accepted encrypted key, then activates it for every organization.
   */
  async validateAndActivate(licenseKey: string): Promise<boolean> {
    if (isCloudDeployment()) {
      throw new ForbiddenException(
        'Licenses apply only to self-hosted installations.',
      );
    }
    const previous = await this.keys.read();
    const key = licenseKey.trim();
    if (!key || !(await this.client.validate(key))) return false;

    const savedKey = previous && (await this.decrypt(previous));
    if (savedKey !== key) {
      // A preferences editor in another organization cannot replace a working license.
      if (
        savedKey &&
        (this.isActive() || (await this.client.validate(savedKey)))
      ) {
        throw new ConflictException(
          'This server already has an active Enterprise license.',
        );
      }
      const encryptedKey = await this.encrypt(key);
      if (!(await this.keys.replace(previous, encryptedKey))) {
        const current = await this.keys.read();
        if (!current || (await this.decrypt(current)) !== key) {
          throw new ConflictException(
            'The server license changed during activation.',
          );
        }
      }
    }
    if (savedKey === key && (await this.keys.read()) !== previous) {
      throw new ConflictException(
        'The server license changed during activation.',
      );
    }
    this.status.setActive(true);
    return true;
  }

  /**
   * Removes the local license without cancelling the portal subscription.
   */
  async revoke(licenseKey: string): Promise<boolean> {
    if (isCloudDeployment()) {
      throw new ForbiddenException(
        'Licenses apply only to self-hosted installations.',
      );
    }
    const current = await this.keys.read();
    if (!current || (await this.decrypt(current)) !== licenseKey.trim()) {
      return false;
    }
    if (!(await this.keys.remove(current))) {
      throw new ConflictException(
        'The server license changed during revocation.',
      );
    }
    this.status.setActive(false);
    return true;
  }

  /**
   * Applies a fresh result only while the checked server key is still current.
   */
  async revalidate(): Promise<void> {
    if (isCloudDeployment()) return;
    const encryptedKey = await this.keys.read();
    const key = encryptedKey && (await this.decrypt(encryptedKey));
    // Lost encryption keys require reactivation. Transport failures throw and
    // leave the last confirmed status intact until the next scheduled check.
    const active = !!key && (await this.client.validate(key));
    if (
      active !== this.status.isActive() &&
      (await this.keys.read()) === encryptedKey
    ) {
      this.status.setActive(active);
    }
  }

  /**
   * Derives a dedicated encryption key for this installation's license.
   */
  private encryptionKey(): Buffer {
    return Buffer.from(
      hkdfSync(
        'sha256',
        this.config.getOrThrow<string>('jwt.secret'),
        Buffer.alloc(0),
        'bigcapital:server-enterprise-license:v1',
        32,
      ),
    );
  }

  /**
   * Encrypts the license for background checks using authenticated encryption.
   */
  private encrypt(key: string): Promise<string> {
    return new CompactEncrypt(Buffer.from(key))
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .encrypt(this.encryptionKey());
  }

  /**
   * Decrypts the server credential without any organization context.
   */
  private async decrypt(encryptedKey: string): Promise<string | undefined> {
    try {
      const { plaintext } = await compactDecrypt(
        encryptedKey,
        this.encryptionKey(),
        {
          keyManagementAlgorithms: ['dir'],
          contentEncryptionAlgorithms: ['A256GCM'],
        },
      );
      return Buffer.from(plaintext).toString('utf8');
    } catch {
      this.logger.warn(
        'The server license key is unreadable. Re-enter the license to restore access.',
      );
      return undefined;
    }
  }
}
