import { castArray, isEmpty } from 'lodash';
import { ERRORS } from './constants';
import { CommonMailOptions } from './MailNotification.types';
import { ServiceError } from '../Items/ServiceError';

/**
 * Normalizes the draft's address lists while keeping the server's sender choices.
 */
export function parseMailOptions(
  mailOptions: CommonMailOptions,
  overridedOptions: Partial<CommonMailOptions>,
): CommonMailOptions {
  const mergedMessageOptions = {
    ...mailOptions,
    ...overridedOptions,
    fromOptions: mailOptions.fromOptions,
  };
  const parsedMessageOptions = {
    ...mergedMessageOptions,
    from: mergedMessageOptions?.from
      ? castArray(mergedMessageOptions?.from)
      : [],
    to: mergedMessageOptions?.to ? castArray(mergedMessageOptions?.to) : [],
    cc: mergedMessageOptions?.cc ? castArray(mergedMessageOptions?.cc) : [],
    bcc: mergedMessageOptions?.bcc ? castArray(mergedMessageOptions?.bcc) : [],
  };
  return parsedMessageOptions;
}

/**
 * Requires a sender, recipients, subject and message before delivery.
 */
export function validateRequiredMailOptions(
  mailOptions: Partial<CommonMailOptions>,
) {
  if (isEmpty(mailOptions.from)) {
    throw new ServiceError(ERRORS.MAIL_FROM_NOT_FOUND);
  }
  if (isEmpty(mailOptions.to)) {
    throw new ServiceError(ERRORS.MAIL_TO_NOT_FOUND);
  }
  if (isEmpty(mailOptions.subject)) {
    throw new ServiceError(ERRORS.MAIL_SUBJECT_NOT_FOUND);
  }
  if (isEmpty(mailOptions.message)) {
    throw new ServiceError(ERRORS.MAIL_BODY_NOT_FOUND);
  }
}

/**
 * Applies draft overrides and checks that the message is ready to send.
 */
export const mergeAndValidateMailOptions = (
  mailOptions: CommonMailOptions,
  overridedOptions: Partial<CommonMailOptions>,
): CommonMailOptions => {
  const parsedMessageOptions = parseMailOptions(mailOptions, overridedOptions);
  validateRequiredMailOptions(parsedMessageOptions);

  return parsedMessageOptions;
};
