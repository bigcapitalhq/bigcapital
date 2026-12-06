import { Callout, Intent } from '@blueprintjs/core';
import React from 'react';
import intl from 'react-intl-universal';
import { useLocation, useParams } from 'react-router-dom';
import '@/style/pages/ManualJournal/MakeJournal.scss';
import { MakeJournalEntriesForm } from './MakeJournalEntriesForm';
import { MakeJournalProvider } from './MakeJournalProvider';
import { DashboardInsider } from '@/components';
import { useManualJournalTemplate } from '@/ee/journal-templates/hooks/query/queries';

/**
 * Make journal entries page.
 */
export function MakeJournalEntriesPage() {
  const { id: journalId } = useParams<{ id?: string }>();
  const { search } = useLocation();
  const templateParam = journalId
    ? null
    : new URLSearchParams(search).get('templateId');
  const templateId = Number(templateParam);
  const validTemplateId = Number.isSafeInteger(templateId) && templateId > 0;
  const template = useManualJournalTemplate(
    validTemplateId ? templateId : undefined,
  );

  if (template.isLoading) {
    return <DashboardInsider loading />;
  }
  if (
    (templateParam !== null && !validTemplateId) ||
    (template.isError && !template.data)
  ) {
    return (
      <Callout intent={Intent.DANGER}>
        {intl.get('journal_template.load_error')}
      </Callout>
    );
  }

  return (
    <MakeJournalProvider journalId={journalId} key={templateParam ?? journalId}>
      <MakeJournalEntriesForm initialTemplate={template.data} />
    </MakeJournalProvider>
  );
}
