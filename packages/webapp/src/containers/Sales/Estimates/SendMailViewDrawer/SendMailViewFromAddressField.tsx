import { FormGroup, HTMLSelect } from '@blueprintjs/core';
import { useFormikContext } from 'formik';
import { useId } from 'react';
import intl from 'react-intl-universal';
import type { MailAddress, SendMailViewFormValues } from './_types';
import type { ChangeEvent } from 'react';

interface SendMailViewFromAddressFieldProps {
  fromOptions?: MailAddress[];
}

/**
 * Displays the sender's name alongside the exact address used for delivery.
 */
function renderSender({ label, mail }: MailAddress) {
  return (
    <option key={mail} value={mail}>
      {label ? `${label} <${mail}>` : mail}
    </option>
  );
}

/**
 * Restricts the From field to one sender offered by the organization.
 */
export function SendMailViewFromAddressField({
  fromOptions,
}: SendMailViewFromAddressFieldProps) {
  const id = useId();
  const { values, setFieldValue, isSubmitting } =
    useFormikContext<SendMailViewFormValues>();

  if (!fromOptions?.length) return null;

  /**
   * Preserves the mail API's single-element address array.
   */
  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    setFieldValue('from', [event.currentTarget.value]);
  }

  return (
    <FormGroup label={intl.get('from')} labelFor={id}>
      <HTMLSelect
        id={id}
        name="from"
        value={values.from[0]}
        onChange={handleChange}
        disabled={isSubmitting || fromOptions.length === 1}
        fill
        large
      >
        {fromOptions.map(renderSender)}
      </HTMLSelect>
    </FormGroup>
  );
}
