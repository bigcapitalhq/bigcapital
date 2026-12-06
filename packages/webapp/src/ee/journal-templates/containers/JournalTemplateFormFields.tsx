import {
  Button,
  Callout,
  Intent,
  SegmentedControl,
  Switch,
} from '@blueprintjs/core';
import { css } from '@emotion/css';
import { useTheme } from '@emotion/react';
import { Form, useFormikContext } from 'formik';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useJournalTemplateFormContext } from './JournalTemplateFormBoot';
import {
  switchJournalTemplateMode,
  type JournalTemplateFormValues,
} from './journalTemplateFormValues';
import { JOURNAL_TEMPLATE_REPORTING_LABELS } from './journalTemplateLabels';
import {
  FFormGroup,
  FieldRequiredHint,
  FInputGroup,
  FSelect,
  FTextArea,
  PageForm,
  Stack,
} from '@/components';
import { DATATYPES_LENGTH } from '@/constants/dataTypes';
import { getMakeJournalFieldsStyle } from '@/containers/Accounting/MakeJournal/fieldsStyle';
import { MakeJournalEntriesTable } from '@/containers/Accounting/MakeJournal/MakeJournalEntriesTable';
import { defaultEntry } from '@/containers/Accounting/MakeJournal/utils';

export function JournalTemplateFormFields() {
  const { accounts, currencies, taxRates } = useJournalTemplateFormContext();
  const history = useHistory();
  const theme = useTheme();
  const {
    values,
    setFieldValue,
    setValues,
    errors,
    submitCount,
    status,
    isSubmitting,
  } = useFormikContext<JournalTemplateFormValues>();
  const reportingOptions = Object.entries(
    JOURNAL_TEMPLATE_REPORTING_LABELS,
  ).map(([value, key]) => ({ value, label: intl.get(key) }));

  return (
    <Form
      className={css({
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        overflow: 'hidden',
      })}
    >
      <PageForm flex={1}>
        <PageForm.Body>
          <PageForm.Header>
            <Stack
              spacing={18}
              flex={1}
              className={getMakeJournalFieldsStyle(theme)}
            >
              <FFormGroup
                name="name"
                label={intl.get('journal_template.name')}
                labelFor="journal-template-name"
                labelInfo={<FieldRequiredHint />}
                inline
              >
                <FInputGroup
                  name="name"
                  id="journal-template-name"
                  maxLength={DATATYPES_LENGTH.STRING}
                  fill
                />
              </FFormGroup>
              <FFormGroup
                name="reference"
                label={intl.get('reference')}
                labelFor="journal-template-reference"
                inline
              >
                <FInputGroup
                  name="reference"
                  id="journal-template-reference"
                  maxLength={DATATYPES_LENGTH.STRING}
                  fill
                />
              </FFormGroup>
              <FFormGroup
                name="description"
                label={intl.get('notes')}
                labelFor="journal-template-notes"
                labelInfo={<FieldRequiredHint />}
                inline
              >
                <FTextArea
                  name="description"
                  id="journal-template-notes"
                  rows={3}
                  maxLength={DATATYPES_LENGTH.STRING}
                  fill
                />
              </FFormGroup>
              <FFormGroup
                name="basis"
                label={intl.get('journal_template.reporting_method')}
                inline
              >
                <SegmentedControl
                  size="small"
                  aria-label={intl.get('journal_template.reporting_method')}
                  value={values.basis || 'general'}
                  onValueChange={(value) =>
                    void setFieldValue(
                      'basis',
                      value === 'general' ? '' : value,
                    )
                  }
                  options={reportingOptions}
                />
              </FFormGroup>
              <FFormGroup
                name="currencyCode"
                label={intl.get('currency')}
                labelFor="journal-template-currency"
                inline
              >
                <FSelect
                  name="currencyCode"
                  items={currencies}
                  valueAccessor="currencyCode"
                  labelAccessor="currencyName"
                  textAccessor="currencyCode"
                  buttonProps={{ id: 'journal-template-currency' }}
                  popoverProps={{
                    inline: true,
                    minimal: true,
                    captureDismiss: true,
                  }}
                />
              </FFormGroup>
            </Stack>
          </PageForm.Header>
          <Stack spacing={12} className={css({ padding: '18px 32px' })}>
            <Switch
              className={css({ alignSelf: 'flex-end', marginBottom: 0 })}
              label={intl.get('journal_template.enter_amount')}
              checked={values.enterAmount}
              onChange={(event) =>
                void setValues(
                  switchJournalTemplateMode(
                    values,
                    event.currentTarget.checked,
                  ),
                )
              }
            />
            <MakeJournalEntriesTable
              templateMode={values.enterAmount ? 'amount' : 'type'}
              accounts={accounts}
              taxRates={taxRates}
              entries={values.entries}
              defaultEntry={defaultEntry}
              currencyCode={values.currencyCode}
              onChange={(entries) => void setFieldValue('entries', entries)}
            />
            {submitCount > 0 && typeof errors.entries === 'string' && (
              <Callout intent={Intent.DANGER}>{errors.entries}</Callout>
            )}
            {typeof status === 'string' && (
              <Callout intent={Intent.DANGER}>{status}</Callout>
            )}
          </Stack>
        </PageForm.Body>
        <PageForm.Footer>
          <PageForm.FooterActions>
            <Button
              type="submit"
              intent={Intent.PRIMARY}
              loading={isSubmitting}
              text={intl.get('journal_template.save')}
            />
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={() => history.push('/manual-journals/templates')}
              text={intl.get('cancel')}
            />
          </PageForm.FooterActions>
        </PageForm.Footer>
      </PageForm>
    </Form>
  );
}
