import { isUtf8 } from 'node:buffer';
import type { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { DocumentModel } from './models/Document.model';
import type { UploadedAttachment } from './Attachments.types';

/**
 * Recover browser UTF-8 filenames that Multer read as Latin-1 multipart headers.
 */
function uploadName(name: string): string {
  const bytes = Buffer.from(name, 'latin1');
  if (bytes.toString('latin1') !== name || !isUtf8(bytes)) return name;
  return bytes.toString('utf8');
}

@Injectable()
export class UploadDocument {
  constructor(
    @Inject(DocumentModel.name)
    private readonly documentModel: TenantModelProxy<typeof DocumentModel>,
  ) {}

  /**
   * Inserts the document metadata.
   * @param file The uploaded file with its tenant-specific storage key.
   * @param trx The active transaction when accepting a private inbox file.
   * @returns The stored document.
   */
  async upload(file: UploadedAttachment, trx?: Knex.Transaction) {
    const insertedDocument = await this.documentModel()
      .query(trx)
      .insert({
        key: file.key,
        mimeType: file.mimetype,
        size: file.size,
        originName: uploadName(file.originalname),
      });
    return insertedDocument;
  }
}
