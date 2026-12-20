import React from 'react';
import { useLocation, useParams } from 'react-router-dom';
import '@/style/pages/ManualJournal/MakeJournal.scss';
import { MakeJournalEntriesForm } from './MakeJournalEntriesForm';
import { MakeJournalProvider } from './MakeJournalProvider';

type MakeJournalLocationState = {
  templateId?: number;
};

/**
 * Make journal entries page.
 */
export function MakeJournalEntriesPage() {
  const { id: journalId } = useParams<{ id?: string }>();
  const location = useLocation<MakeJournalLocationState | undefined>();
  const queryTemplateId = Number(
    new URLSearchParams(location.search).get('template_id'),
  );
  const templateId =
    location.state?.templateId ??
    (Number.isInteger(queryTemplateId) && queryTemplateId > 0
      ? queryTemplateId
      : undefined);

  return (
    <MakeJournalProvider journalId={journalId} templateId={templateId}>
      <MakeJournalEntriesForm />
    </MakeJournalProvider>
  );
}
