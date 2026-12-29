import { Tab, Tabs } from '@blueprintjs/core';
import { lazy, Suspense, useState } from 'react';
import intl from 'react-intl-universal';
import styles from './DocumentsPage.module.scss';
import { DocumentsTable } from './DocumentsTable';
import { DocumentsUploader } from './DocumentsUploader';
import { Can, DashboardInsider, DashboardPageContent } from '@/components';
import { ContentLoading } from '@/components/Loading';
import { AbilitySubject, AttachmentAction } from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { FeatureFlags } from '@/constants/featureFlags';
import { AttachmentsViewerDialog } from '@/containers/Attachments/AttachmentsViewerDialog';
import { useAbilityContext } from '@/hooks';
import { useFeatureCan } from '@/hooks/state';

const GmailInvoicesPanel = lazy(() =>
  import('@/containers/GmailInvoices/GmailInvoicesPanel').then((m) => ({
    default: m.GmailInvoicesPanel,
  })),
);

function DocumentsContent() {
  return (
    <>
      <Can I={AttachmentAction.Create} a={AbilitySubject.Attachment}>
        <DocumentsUploader />
      </Can>
      <DocumentsTable />
    </>
  );
}

function DocumentsTabs() {
  const [selectedTab, setSelectedTab] = useState('documents');
  // Loaded once it's opened, then kept to not stop a running fetch or lose the
  // Gmail connection when the tab is switched.
  const [isGmailOpened, setIsGmailOpened] = useState(false);

  const handleTabChange = (tab: string | number) => {
    setSelectedTab(String(tab));
    if (tab === 'gmail-invoices') setIsGmailOpened(true);
  };

  return (
    <Tabs
      id="documents-tabs"
      className={styles.tabs}
      size="large"
      selectedTabId={selectedTab}
      onChange={handleTabChange}
    >
      <Tab
        id="documents"
        title={intl.get('sidebar.documents')}
        panel={<DocumentsContent />}
      />
      <Tab
        id="gmail-invoices"
        title={intl.get('gmail_invoices.title')}
        panel={
          <Suspense fallback={<ContentLoading />}>
            {isGmailOpened && <GmailInvoicesPanel />}
          </Suspense>
        }
      />
    </Tabs>
  );
}

/**
 * Uploads documents and lists the uploaded ones to create transactions from.
 */
export function DocumentsPage() {
  const ability = useAbilityContext();
  const { featureCan } = useFeatureCan();
  const hasGmailInvoices =
    featureCan(FeatureFlags.GmailInvoices) &&
    ability.can(AttachmentAction.Create, AbilitySubject.Attachment);

  return (
    <DashboardInsider name={'documents'}>
      <DashboardPageContent>
        {hasGmailInvoices ? <DocumentsTabs /> : <DocumentsContent />}
      </DashboardPageContent>

      <AttachmentsViewerDialog dialogName={DialogsName.AttachmentsViewer} />
    </DashboardInsider>
  );
}
