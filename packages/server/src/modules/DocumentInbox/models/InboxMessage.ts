import { Model, type QueryBuilder } from 'objection';
import { BaseModel } from '@/models/Model';
import { InboxFile } from './InboxFile';

/** Minimal receipt for deduplication and grouping files in one user's inbox. */
export class InboxMessage extends BaseModel {
  static tableName = 'document_inbox_messages';
  inboxId: number;
  emailId: string;
  sender: string;
  subject: string;
  receivedAt: Date;
  expiresAt: Date;
  automatic: boolean;
  omittedCount: number;
  files: InboxFile[];

  /** Preserve the original attachment order when loading messages. */
  static get relationMappings() {
    return {
      files: {
        relation: Model.HasManyRelation,
        modelClass: InboxFile,
        join: {
          from: 'document_inbox_messages.id',
          to: 'document_inbox_files.messageId',
        },
        /** Use the upload order as a stable order for otherwise identical filenames. */
        modify(query: QueryBuilder<InboxFile>) {
          query.orderBy('id');
        },
      },
    };
  }
}
