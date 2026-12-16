import { Inject, Injectable } from '@nestjs/common';
import { EnterpriseLicense } from './models/EnterpriseLicense.model';

const licenseId = 1;

/** Stores only the server credential, independently of tenant databases and settings. */
@Injectable()
export class EnterpriseLicenseKeyStore {
  constructor(
    @Inject(EnterpriseLicense.name)
    private readonly licenseModel: typeof EnterpriseLicense,
  ) {}

  /** Reads the encrypted key shared by every organization on the installation. */
  async read(): Promise<string | null> {
    const license = await this.licenseModel
      .query()
      .select('encryptedKey')
      .findById(licenseId);
    return license?.encryptedKey ?? null;
  }

  /** A simultaneous activation must not overwrite a key that another request just saved. */
  async replace(
    previous: string | null,
    encryptedKey: string,
  ): Promise<boolean> {
    const updated = await this.licenseModel
      .query()
      .where({ id: licenseId, encryptedKey: previous })
      .patch({ encryptedKey });
    return updated === 1;
  }
}
