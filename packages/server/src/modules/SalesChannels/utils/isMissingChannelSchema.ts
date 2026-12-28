import { snakeCase } from 'lodash';
import { DBError } from 'objection';
import type { SalesChannel } from '../models/SalesChannel';

/**
 * Recognizes missing channel tables or a specified pending column without hiding other query failures.
 */
export function isMissingChannelSchema(
  error: unknown,
  column?: keyof SalesChannel,
): boolean {
  const cause = error instanceof DBError ? error.nativeError : error;
  if (!cause || typeof cause !== 'object' || !('code' in cause)) return false;
  if (cause.code === 'ER_NO_SUCH_TABLE') return true;
  if (cause.code !== 'ER_BAD_FIELD_ERROR' || !column) return false;

  // The driver's message can include the entire query, including unrelated columns.
  const message =
    'sqlMessage' in cause
      ? cause.sqlMessage
      : 'message' in cause && cause.message;
  return (
    typeof message === 'string' &&
    message.toLowerCase().includes(snakeCase(column))
  );
}
