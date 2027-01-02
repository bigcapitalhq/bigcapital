import { Model } from 'objection';
import { BaseModel } from '@/models/Model';
import { DocumentModel } from '@/modules/Attachments/models/Document.model';

export const inboxStatuses = [
  'processing',
  'pending',
  'filed',
  'discarded',
  'failed',
  'blocked',
] as const;
export const inboxReasons = [
  'unsupported',
  'empty',
  'too_large',
  'unsafe',
  'duplicate',
  'other_sender',
  'unverified',
  'capacity',
  'unavailable',
] as const;
export type InboxReason = (typeof inboxReasons)[number];

/** A private object until its key is transferred to a document in a tenant transaction. */
export class InboxFile extends BaseModel {
  static tableName = 'document_inbox_files';
  messageId: number;
  attachmentId: string;
  fileName: string;
  mimeType: string;
  size: number | null;
  fileKey: string | null;
  fileHash: string | null;
  status: (typeof inboxStatuses)[number];
  reason: InboxReason | null;
  automatic: boolean;
  documentId: number | null;
  document?: DocumentModel;
  updatedAt: Date;

  /** Track interrupted work and the most recent automatic filing. */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /** A deleted document must not leave a working link in recent activity. */
  static get relationMappings() {
    return {
      document: {
        relation: Model.BelongsToOneRelation,
        modelClass: DocumentModel,
        join: { from: 'document_inbox_files.documentId', to: 'documents.id' },
      },
    };
  }
}
