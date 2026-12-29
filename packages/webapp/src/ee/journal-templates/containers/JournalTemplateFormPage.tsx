import { useParams } from 'react-router-dom';
import { JournalTemplateForm } from './JournalTemplateForm';
import { JournalTemplateFormBoot } from './JournalTemplateFormBoot';

export function JournalTemplateFormPage() {
  const { id } = useParams<{ id?: string }>();

  return (
    <JournalTemplateFormBoot templateIdParam={id}>
      <JournalTemplateForm />
    </JournalTemplateFormBoot>
  );
}
