import { IModelMetaField2 } from '@/interfaces/Model';
import { ImportModelShape } from './models/Import';

export interface ImportMappingAttr {
  from: string;
  to: string;
  group?: string;
  dateFormat?: string;
}

export interface ImportValidationError {
  index: number;
  property: string;
  constraints: Record<string, string>;
}

export type ResourceMetaFieldsMap = { [key: string]: IModelMetaField2 };

export interface ImportInsertError {
  rowNumber: number;
  errorCode: string;
  errorMessage: string;
}

export interface ImportFileUploadPOJO {
  import: {
    importId: string;
    resource: string;
  };
  sheetColumns: string[];
  resourceColumns: {
    key: string;
    name: string;
    required?: boolean;
    hint?: string;
  }[];
}

export interface ImportFileMapPOJO {
  import: {
    importId: string;
    resource: string;
  };
}

export interface ImportFilePreviewPOJO {
  resource: string;
  createdCount: number;
  skippedCount: number;
  totalCount: number;
  errorsCount: number;
  errors: ImportInsertError[];
  unmappedColumns: string[];
  unmappedColumnsCount: number;
}

export interface ImportOperSuccess {
  data: unknown;
  index: number;
}

export interface ImportOperError {
  error: ImportInsertError[];
  index: number;
}

export interface ImportableContext {
  import: ImportModelShape;
  rowIndex: number;
}

export const ImportDateFormats = [
  'yyyy-MM-dd',
  'dd.MM.yy',
  'MM/dd/yy',
  'dd/MMM/yyyy',
];

export interface ImportFileProcessResult {
  meta: ImportFilePreviewPOJO;
  params: Record<string, unknown>;
}

export interface IImportFileCommitedEventPayload
  extends ImportFileProcessResult {
  importId: string;
}

export type ImportFormat = 'csv' | 'xls' | 'xlsx';

export interface ImportFileUploadedPayload {
  importId: string;
  resource: string;
  format: ImportFormat;
  columnCount: number;
}

export interface ImportColumnsMappedPayload {
  importId: string;
  resource: string;
  mappedColumnsCount: number;
}

export type ImportPreviewedPayload = Pick<
  IImportFileCommitedEventPayload,
  'importId' | 'meta'
>;

export interface ImportFailedPayload {
  stage: 'upload' | 'mapping' | 'preview' | 'commit';
  errorCode: string;
  importId?: string;
  resource?: string;
}
