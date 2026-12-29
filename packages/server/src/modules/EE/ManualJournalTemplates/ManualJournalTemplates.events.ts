import type { Knex } from 'knex';
import type { ManualJournalTemplateDto } from './dtos/ManualJournalTemplate.dto';
import type { ManualJournalTemplate } from './models/ManualJournalTemplate';

// Both lifecycle events run inside the command transaction, before commit.
export const manualJournalTemplateEvents = {
  onCreating: 'onManualJournalTemplateCreating',
  onCreated: 'onManualJournalTemplateCreated',
  onEditing: 'onManualJournalTemplateEditing',
  onEdited: 'onManualJournalTemplateEdited',
  onDeleting: 'onManualJournalTemplateDeleting',
  onDeleted: 'onManualJournalTemplateDeleted',
  onBulkDeleting: 'onManualJournalTemplatesBulkDeleting',
  onBulkDeleted: 'onManualJournalTemplatesBulkDeleted',
} as const;

export interface ManualJournalTemplateCreatingPayload {
  templateDTO: ManualJournalTemplateDto;
  trx: Knex.Transaction;
}

export interface ManualJournalTemplateCreatedPayload
  extends ManualJournalTemplateCreatingPayload {
  templateId: number;
  template: ManualJournalTemplate;
}

export interface ManualJournalTemplateDeletingPayload {
  templateId: number;
  oldTemplate: ManualJournalTemplate;
  trx: Knex.Transaction;
}

export interface ManualJournalTemplateEditingPayload
  extends ManualJournalTemplateCreatingPayload {
  templateId: number;
  oldTemplate: ManualJournalTemplate;
}

export interface ManualJournalTemplateEditedPayload
  extends ManualJournalTemplateEditingPayload {
  template: ManualJournalTemplate;
}

export interface ManualJournalTemplatesBulkDeletingPayload {
  templateIds: number[];
  oldTemplates: ManualJournalTemplate[];
  trx: Knex.Transaction;
}
