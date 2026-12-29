import * as Multer from 'multer';
import * as path from 'path';
import { fromBuffer as fileTypeFromBuffer } from 'file-type';
import { ServiceError } from '../Items/ServiceError';
import type { ImportFormat } from './interfaces';

/**
 * Resolve the storage directory for temporary import files.
 */
export const getImportsStoragePath = () => {
  return path.join(global.__static_dirname, `/imports`);
};

export const SHEET_FORMATS = new Map<string, ImportFormat>([
  ['text/csv', 'csv'],
  ['application/vnd.ms-excel', 'xls'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
]);

/**
 * Accept only the supported spreadsheet MIME types before writing an upload.
 */
export function allowSheetExtensions(req, file, cb) {
  if (!SHEET_FORMATS.has(file.mimetype)) {
    cb(new ServiceError('IMPORTED_FILE_EXTENSION_INVALID'));
    return;
  }
  cb(null, true);
}

// Guards against MIME-type spoofing by inspecting actual file bytes via file-type.
// CSV files have no magic bytes so fileTypeFromBuffer returns undefined for them;
// the Multer layer already validated the MIME type in that case, so undefined is allowed.
/**
 * Reject a file when its detected binary format is unsupported.
 */
export async function validateImportFileMagicBytes(
  buffer: Buffer,
): Promise<void> {
  const detected = await fileTypeFromBuffer(buffer);

  // file-type returns undefined for plain text (CSV) — allow through.
  if (!detected) return;

  if (!SHEET_FORMATS.has(detected.mime)) {
    throw new ServiceError('IMPORTED_FILE_EXTENSION_INVALID');
  }
}

const storage = Multer.diskStorage({
  /**
   * Store each upload in the import directory.
   */
  destination: function (req, file, cb) {
    const path = getImportsStoragePath();
    cb(null, path);
  },
  /**
   * Assign a temporary name independent of the original filename.
   */
  filename: function (req, file, cb) {
    // Add the creation timestamp to clean up temp files later.
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix);
  },
});

export const uploadImportFileMulterOptions = {
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: allowSheetExtensions,
};
