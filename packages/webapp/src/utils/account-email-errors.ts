import intl from 'react-intl-universal';

/**
 * Translates a disposable inbox rejection from API errors or a bulk invitation row.
 */
export function getDisposableEmailError(
  errors: ReadonlyArray<{ type?: string }> | string,
): string | undefined {
  const entries = typeof errors === 'string' ? [{ type: errors }] : errors;
  for (const { type } of entries) {
    if (type === 'DISPOSABLE_EMAIL_NOT_ALLOWED') {
      return intl.get('disposable_email_not_allowed');
    }
  }
}
