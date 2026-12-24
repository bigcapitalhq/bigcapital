import { Intent } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import type { ManualJournalTemplateList } from '@bigcapital/sdk-ts';
import { Icon } from '@/components';
import { AbilitySubject, ManualJournalAction } from '@/constants/abilityOption';
import { DRAWERS } from '@/constants/drawers';
import { useDrawerActions } from '@/hooks/state/dashboard';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export interface JournalTemplateActionsProps {
  template: ManualJournalTemplateList[number];
  onDelete: (template: ManualJournalTemplateList[number]) => void;
}

export function useJournalTemplateActions({
  template,
  onDelete,
}: JournalTemplateActionsProps) {
  const history = useHistory();
  const ability = useAbilityContext();
  const { closeDrawer } = useDrawerActions();

  const navigateToForm = (path: string, state?: Record<string, unknown>) => {
    closeDrawer(DRAWERS.JOURNAL_TEMPLATE_DETAILS);
    history.push(path, state);
  };

  return [
    {
      permission: ManualJournalAction.Create,
      icon: <Icon icon="play-16" iconSize={16} />,
      text: intl.get('journal_template.use_template'),
      intent: Intent.SUCCESS,
      onClick: () =>
        navigateToForm(`/make-journal-entry?template_id=${template.id}`, {
          templateId: template.id,
        }),
    },
    {
      permission: ManualJournalAction.Edit,
      icon: <Icon icon="pen-18" />,
      text: intl.get('edit'),
      onClick: () =>
        navigateToForm(`/manual-journals/templates/${template.id}/edit`),
    },
    {
      permission: ManualJournalAction.Delete,
      icon: <Icon icon="trash-16" iconSize={16} />,
      text: intl.get('delete'),
      intent: Intent.DANGER,
      onClick: () => onDelete(template),
    },
  ].filter(({ permission }) =>
    ability.can(permission, AbilitySubject.ManualJournal),
  );
}
