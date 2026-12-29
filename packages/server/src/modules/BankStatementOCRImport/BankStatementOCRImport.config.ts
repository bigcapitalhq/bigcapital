import { registerAs, type ConfigType } from '@nestjs/config';

/** Applies bounded fallback limits when a setting is missing or invalid. */
function limit(
  value: string | undefined,
  fallback: number,
  maximum: number,
): number {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 && number <= maximum
    ? number
    : fallback;
}

/** Keeps the paid document processor opt-in and its credentials server-side. */
function readStatementConfig() {
  const region = process.env.LLAMA_CLOUD_REGION?.trim().toLowerCase() || 'na';
  const apiKey = ['na', 'eu'].includes(region)
    ? process.env.LLAMA_CLOUD_API_KEY?.trim()
    : undefined;
  return {
    enabled:
      process.env.BANK_STATEMENT_OCR_ENABLED === 'true' && Boolean(apiKey),
    apiKey,
    baseUrl:
      region === 'eu'
        ? 'https://api.cloud.eu.llamaindex.ai'
        : 'https://api.cloud.llamaindex.ai',
    projectId: process.env.LLAMA_CLOUD_PROJECT_ID?.trim() || undefined,
    timeoutMs: limit(process.env.BANK_STATEMENT_OCR_TIMEOUT_MS, 120000, 600000),
    maxFileSizeMb: limit(process.env.BANK_STATEMENT_MAX_FILE_SIZE_MB, 20, 100),
    maxPages: limit(process.env.BANK_STATEMENT_MAX_PAGES, 50, 500),
    draftExpiryDays: limit(process.env.BANK_STATEMENT_DRAFT_EXPIRY_DAYS, 7, 90),
  };
}

export const statementConfig = registerAs(
  'bankStatementOCR',
  readStatementConfig,
);
export type StatementConfig = ConfigType<typeof statementConfig>;
