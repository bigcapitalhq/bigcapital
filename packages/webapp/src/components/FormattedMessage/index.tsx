import intl from 'react-intl-universal';
import type { ReactElement } from 'react';

interface FormattedMessageProps {
  id: string;
  values?: Record<string, any>;
}

interface FormattedHTMLMessageProps extends FormattedMessageProps {
  defaultMessage?: string;
}

/**
 * Renders a translated text message with its interpolation values.
 */
export function FormattedMessage({
  id,
  values,
}: FormattedMessageProps): ReactElement {
  return <>{intl.get(id, values)}</>;
}

/**
 * Renders a translated HTML message with an optional fallback.
 */
export function FormattedHTMLMessage({
  values,
  ...descriptor
}: FormattedHTMLMessageProps): ReactElement {
  // `formatHTMLMessage` is typed as returning a string. Wrap it in a fragment
  // so the component also has a valid return type before TypeScript 5.1.
  return <>{intl.formatHTMLMessage(descriptor, values)}</>;
}

export const T = FormattedMessage;
