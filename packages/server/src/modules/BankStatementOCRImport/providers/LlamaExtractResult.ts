import { z } from 'zod/v4';
import { bankStatementSchema } from '../BankStatementExtraction.schema';
import type { ExtractedBankStatementRow } from '../BankStatementExtraction.types';

const field = z.object({
  confidence: z.number().min(0).max(1).nullish(),
  citation: z.array(z.object({ page: z.number().int().positive() })).nullish(),
});

const metadata = z.object({
  field_metadata: z.object({
    document_metadata: z.object({ transactions: z.array(z.unknown()) }),
  }),
});

const usageSchema = z.object({
  credits: z.number().nonnegative().nullish(),
  extract_credits: z.number().nonnegative().nullish(),
  parse_credits: z.number().nonnegative().nullish(),
});

const completedJob = z.object({
  extract_result: bankStatementSchema,
  extract_metadata: z.unknown(),
  usage: usageSchema.nullish(),
});

/** Summarizes only populated cells and ignores unavailable evidence. */
function rowSource(row: ExtractedBankStatementRow, evidence: unknown) {
  const cells = z.record(z.string(), z.unknown()).safeParse(evidence);
  let pageNumber: number | null = null;
  let confidence: number | null = null;
  if (cells.success) {
    for (const [key, value] of Object.entries(row)) {
      if (!value) continue;
      const result = field.safeParse(cells.data[key]);
      if (!result.success) continue;
      pageNumber ??= result.data.citation?.[0]?.page ?? null;
      const score = result.data.confidence;
      if (score != null) confidence = Math.min(confidence ?? 1, score);
    }
  }
  return { pageNumber, confidence };
}

/** Validates the extracted cells and limits the response to review data and billed credits. */
export function readExtractionResult(payload: unknown) {
  const {
    extract_result: statement,
    extract_metadata,
    usage,
  } = completedJob.parse(payload);
  const parsed = metadata.safeParse(extract_metadata);
  const rows = parsed.success
    ? parsed.data.field_metadata.document_metadata.transactions
    : [];
  return {
    statement,
    sources: statement.transactions.map(
      /** Preserve the row index used by the provider's field citations. */
      (row, index) => rowSource(row, rows[index]),
    ),
    usage: usage
      ? {
          credits: usage.credits ?? null,
          extractCredits: usage.extract_credits ?? null,
          parseCredits: usage.parse_credits ?? null,
        }
      : null,
  };
}
