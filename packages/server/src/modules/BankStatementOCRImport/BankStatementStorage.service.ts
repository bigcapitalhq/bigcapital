import { randomUUID } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { S3StorageService } from '@/modules/S3/S3Storage.service';

/** Keeps object keys and provider diagnostics out of HTTP errors and logs. */
function storageUnavailable(): never {
  throw new ServiceUnavailableException(
    'Bank statement storage is unavailable.',
  );
}

@Injectable()
export class BankStatementStorageService {
  /** Uses the configured private bucket for statement drafts. */
  constructor(private readonly storage: S3StorageService) {}

  /** Generates a tenant-scoped key independent of the uploaded filename. */
  public createKey(organizationId: string): string {
    if (!organizationId || !/^[a-zA-Z0-9_-]+$/.test(organizationId)) {
      storageUnavailable();
    }
    return `${organizationId}/bank-statements/${randomUUID()}`;
  }

  /** Stores a validated statement with its original media type. */
  public upload(
    key: string,
    file: Pick<Express.Multer.File, 'buffer' | 'mimetype'>,
  ): Promise<void> {
    return this.storage
      .uploadObject({ key, body: file.buffer, contentType: file.mimetype })
      .catch(storageUnavailable);
  }

  /** Retrieves the stored statement without creating a shareable URL. */
  public read(key: string): Promise<Buffer> {
    return this.storage.getObjectBuffer(key).catch(storageUnavailable);
  }

  /** Surfaces a failed deletion so the draft can be cleaned up later. */
  public remove(key: string): Promise<void> {
    return this.storage.deleteObject(key).catch(storageUnavailable);
  }
}
