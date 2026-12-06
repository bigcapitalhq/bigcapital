import { Button, Intent, Menu, MenuItem, Popover } from '@blueprintjs/core';
import { css } from '@emotion/css';
import { useFormikContext } from 'formik';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { applyJournalTemplate } from './journalTemplateFormValues';
import type { MakeJournalFormValues } from '@/containers/Accounting/MakeJournal/utils';
import { AppToaster } from '@/components';
import {
  useLoadManualJournalTemplate,
  useManualJournalTemplates,
} from '@/ee/journal-templates/hooks/query/queries';
import { useCurrentOrganizationBaseCurrency } from '@/hooks/query';

export function UseJournalTemplateButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const history = useHistory();
  const templates = useManualJournalTemplates(isOpen);
  const loadTemplate = useLoadManualJournalTemplate();
  const { setValues, setErrors, setTouched, isSubmitting } =
    useFormikContext<MakeJournalFormValues>();
  const baseCurrency = useCurrentOrganizationBaseCurrency() ?? '';

  const handleUseTemplate = async (id: number) => {
    setIsOpen(false);
    setIsApplying(true);
    try {
      const template = await loadTemplate(id);
      setErrors({});
      void setTouched({}, false);
      await setValues(
        (journal) => applyJournalTemplate(journal, template, baseCurrency),
        false,
      );
    } catch {
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('journal_template.load_error'),
      });
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <Popover
      isOpen={isOpen}
      onInteraction={setIsOpen}
      minimal
      placement="bottom-start"
      content={
        <Menu className={css({ maxHeight: 320, overflowY: 'auto' })}>
          {templates.isLoading ? (
            <MenuItem disabled text={intl.get('journal_template.loading')} />
          ) : templates.isError ? (
            <MenuItem
              icon="refresh"
              text={intl.get('journal_template.list_error')}
              onClick={() => void templates.refetch()}
            />
          ) : templates.data?.length ? (
            templates.data.map((template) => (
              <MenuItem
                key={template.id}
                text={template.name}
                onClick={() => void handleUseTemplate(template.id)}
              />
            ))
          ) : (
            <MenuItem disabled text={intl.get('journal_template.empty')} />
          )}
          <MenuItem
            icon="document"
            text={intl.get('journal_template.manage')}
            onClick={() => history.push('/manual-journals/templates')}
          />
        </Menu>
      }
    >
      <Button
        type="button"
        minimal
        icon="document"
        endIcon="chevron-down"
        text={intl.get('journal_template.use')}
        loading={isApplying}
        disabled={isSubmitting}
      />
    </Popover>
  );
}
