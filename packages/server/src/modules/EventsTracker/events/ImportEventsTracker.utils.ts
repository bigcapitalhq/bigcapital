import { v5 as uuidv5 } from 'uuid';
import type { ImportPreviewedPayload } from '@/modules/Import/interfaces';

/**
 * Correlate the stages of one file without exposing its storage filename as the import ID.
 */
export function importKey(importId: string): string {
  return uuidv5(`urn:bigcapital:import:${importId}`, uuidv5.URL);
}

/**
 * Select aggregate record counts, excluding error details, unmapped headers and import parameters.
 */
export function summaryProperties({ importId, meta }: ImportPreviewedPayload) {
  return {
    importKey: importKey(importId),
    resource: meta.resource,
    totalCount: meta.totalCount,
    skippedCount: meta.skippedCount,
    errorsCount: meta.errorsCount,
    unmappedColumnsCount: meta.unmappedColumnsCount,
  };
}
