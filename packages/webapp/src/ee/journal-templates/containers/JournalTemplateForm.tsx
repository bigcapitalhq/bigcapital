import { Intent } from '@blueprintjs/core';
import { Formik, type FormikHelpers } from 'formik';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useJournalTemplateFormContext } from './JournalTemplateFormBoot';
import { JournalTemplateFormFields } from './JournalTemplateFormFields';
import {
  journalTemplateFormValues,
  journalTemplateRequest,
  validateJournalTemplate,
  type JournalTemplateFormValues,
} from './journalTemplateFormValues';
import { AppToaster } from '@/components';

export function JournalTemplateForm() {
  const history = useHistory();
  const { baseCurrency, template, saveTemplate } =
    useJournalTemplateFormContext();

  const handleSubmit = async (
    values: JournalTemplateFormValues,
    { setStatus }: FormikHelpers<JournalTemplateFormValues>,
  ) => {
    setStatus(undefined);
    try {
      await saveTemplate(journalTemplateRequest(values));
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: intl.get('journal_template.saved'),
      });
      history.push('/manual-journals/templates');
    } catch (error) {
      setStatus(templateSaveError(error));
    }
  };

  return (
    <Formik<JournalTemplateFormValues>
      initialValues={journalTemplateFormValues(baseCurrency, template)}
      validate={validateJournalTemplate}
      onSubmit={handleSubmit}
    >
      <JournalTemplateFormFields />
    </Formik>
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
