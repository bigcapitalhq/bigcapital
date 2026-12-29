import { Inject, Injectable } from '@nestjs/common';
import { UniqueViolationError } from 'objection';
import { PRIMARY_LICENSE_SLUG } from './EnterpriseLicense.constants';
import { EnterpriseLicense } from './models/EnterpriseLicense.model';

/** Stores only the server credential, independently of tenant databases and settings. */
@Injectable()
export class EnterpriseLicenseKeyStore {
  constructor(
    @Inject(EnterpriseLicense.name)
    private readonly licenseModel: typeof EnterpriseLicense,
  ) {}

  /**
   * Reads the encrypted key shared by every organization on the installation.
   */
  async read(): Promise<string | null> {
    const license = await this.licenseModel
      .query()
      .select('encryptedKey')
      .findOne({ slug: PRIMARY_LICENSE_SLUG });
    return license?.encryptedKey ?? null;
  }

  /**
   * Creates or replaces the primary credential only if no other activation won the race.
   */
  async replace(
    previous: string | null,
    encryptedKey: string,
  ): Promise<boolean> {
    if (previous === null) {
      try {
        await this.licenseModel
          .query()
          .insert({ slug: PRIMARY_LICENSE_SLUG, encryptedKey });
        return true;
      } catch (error) {
        // A competing first activation already inserted the unique primary slug.
        if (error instanceof UniqueViolationError) return false;
        throw error;
      }
    }

    const updated = await this.licenseModel
      .query()
      .where({ slug: PRIMARY_LICENSE_SLUG, encryptedKey: previous })
      .patch({ encryptedKey });
    return updated === 1;
  }

  /**
   * Deletes only the credential whose ownership was just verified.
   */
  async remove(encryptedKey: string): Promise<boolean> {
    const deleted = await this.licenseModel
      .query()
      .where({ slug: PRIMARY_LICENSE_SLUG, encryptedKey })
      .delete();
    return deleted === 1;
  }
}
