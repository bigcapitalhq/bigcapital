import type { TransformFnParams } from 'class-transformer';

/**
 * Trim text without coercing arrays or objects into valid input.
 */
export function trimText({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}
