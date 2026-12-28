import { Model } from 'objection';
import { TenantBaseModel } from '@/modules/System/models/TenantBaseModel';
import { DocumentLinkModel } from './DocumentLink.model';

export class DocumentModel extends TenantBaseModel {
  originName!: string;
  size!: number;
  mimeType!: string;
  key!: string;
  createdAt!: Date;
  links!: DocumentLinkModel[];

  /**
   * Table name
   */
  static get tableName() {
    return 'documents';
  }

  /**
   * Model timestamps.
   */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /**
   * Connects a document to its linked accounting records.
   */
  static get relationMappings() {
    return {
      links: {
        relation: Model.HasManyRelation,
        modelClass: DocumentLinkModel,
        join: {
          from: 'documents.id',
          to: 'document_links.documentId',
        },
      },
    };
  }
}
