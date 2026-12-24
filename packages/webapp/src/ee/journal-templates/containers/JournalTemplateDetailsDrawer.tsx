import { lazy } from 'react';
import intl from 'react-intl-universal';
import type { JournalTemplateActionsProps } from './useJournalTemplateActions';
import type { WithDrawersProps } from '@/containers/Drawer/withDrawers';
import { Drawer, DrawerSuspense } from '@/components';
import { withDrawers } from '@/containers/Drawer/withDrawers';

const JournalTemplateDetailsContent = lazy(() =>
  import('./JournalTemplateDetailsContent').then((module) => ({
    default: module.JournalTemplateDetailsContent,
  })),
);

interface JournalTemplateDetailsDrawerProps extends WithDrawersProps {
  name: string;
  onDelete: JournalTemplateActionsProps['onDelete'];
}

function JournalTemplateDetailsDrawerInner({
  name,
  isOpen,
  payload,
  onDelete,
}: JournalTemplateDetailsDrawerProps) {
  const templateId = payload?.templateId;

  return (
    <Drawer
      isOpen={isOpen}
      name={name}
      size="65%"
      style={{ minWidth: 'min(700px, 100vw)', maxWidth: '900px' }}
      aria-label={intl.get('journal_template.title')}
    >
      {typeof templateId === 'number' && (
        <DrawerSuspense>
          <JournalTemplateDetailsContent
            templateId={templateId}
            onDelete={onDelete}
          />
        </DrawerSuspense>
      )}
    </Drawer>
  );
}

export const JournalTemplateDetailsDrawer = withDrawers()(
  JournalTemplateDetailsDrawerInner,
);
