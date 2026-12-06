import {
  Button,
  Callout,
  Intent,
  SegmentedControl,
  Switch,
} from '@blueprintjs/core';
import { css } from '@emotion/css';
import { useTheme } from '@emotion/react';
import { Form, Formik, useFormikContext } from 'formik';
import intl from 'react-intl-universal';
import { useHistory, useParams } from 'react-router-dom';
import {
  journalTemplateFormValues,
  journalTemplateRequest,
  switchJournalTemplateMode,
  validateJournalTemplate,
  type JournalTemplateFormValues,
} from './journalTemplateFormValues';
import { JOURNAL_TEMPLATE_REPORTING_LABELS } from './journalTemplateLabels';
import type { AccountsList, CurrenciesListResponse } from '@bigcapital/sdk-ts';
import {
  AppToaster,
  DashboardInsider,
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
import {
  useManualJournalTemplate,
  useSaveManualJournalTemplate,
} from '@/ee/journal-templates/hooks/query/queries';
import {
  useAccounts,
  useCurrencies,
  useCurrentOrganization,
} from '@/hooks/query';

export function JournalTemplateFormPage() {
  const history = useHistory();
  const { id } = useParams<{ id?: string }>();
  const templateId = id === undefined ? undefined : Number(id);
  const validId =
    id === undefined ||
    (Number.isSafeInteger(templateId) && Number(templateId) > 0);
  const template = useManualJournalTemplate(validId ? templateId : undefined);
  const accounts = useAccounts();
  const currencies = useCurrencies();
  const organization = useCurrentOrganization();
  const baseCurrency = organization.data?.metadata?.baseCurrency ?? '';
  const saveTemplate = useSaveManualJournalTemplate(templateId);
  const formQueries = [accounts, currencies, organization, template];
  const hasLoadError =
    !validId || formQueries.some((query) => query.isError && !query.data);

  return (
    <DashboardInsider
      loading={formQueries.some((query) => query.isLoading)}
      name="journal-template-form"
    >
      {hasLoadError ? (
        <Callout intent={Intent.DANGER}>
          {intl.get('journal_template.load_error')}
        </Callout>
      ) : (
        <Formik<JournalTemplateFormValues>
          key={id ?? 'new'}
          initialValues={journalTemplateFormValues(baseCurrency, template.data)}
          validate={validateJournalTemplate}
          onSubmit={async (values, { setStatus }) => {
            setStatus(undefined);
            try {
              await saveTemplate.mutateAsync(journalTemplateRequest(values));
              AppToaster.show({
                intent: Intent.SUCCESS,
                message: intl.get('journal_template.saved'),
              });
              history.push('/manual-journals/templates');
            } catch (error) {
              setStatus(templateSaveError(error));
            }
          }}
        >
          <JournalTemplateForm
            accounts={accounts.data ?? []}
            currencies={currencies.data ?? []}
          />
        </Formik>
      )}
    </DashboardInsider>
  );
}

function templateSaveError(error: unknown): string {
  const response = error as { data?: { errors?: { type?: string }[] } };
  switch (response?.data?.errors?.[0]?.type) {
    case 'accounts_ids_not_found':
      return intl.get('journal_template.account_unavailable');
    case 'could_not_assign_different_currency_to_accounts':
      return intl.get(
        'make_journal.errors.should_add_accounts_in_same_currency_or_base_currency',
      );
    case 'MANUAL_JOURNAL_TAX_RATE_NOT_FOUND':
      return intl.get('journal_template.tax_unavailable');
    default:
      return intl.get('journal_template.save_error');
  }
}

function JournalTemplateForm({
  accounts,
  currencies,
}: {
  accounts: AccountsList;
  currencies: CurrenciesListResponse;
}) {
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
              className={css({ marginBottom: 0 })}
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
            <div>
              {intl.get(
                values.enterAmount
                  ? 'journal_template.amount_hint'
                  : 'journal_template.type_hint',
              )}
            </div>
            <MakeJournalEntriesTable
              templateMode={values.enterAmount ? 'amount' : 'type'}
              accounts={accounts}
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
