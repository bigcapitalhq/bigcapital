import { Tab } from '@blueprintjs/core';
import { lazy, Suspense } from 'react';
import { SendMailViewPreviewTabs } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewTabs';
import { ContentLoading } from '@/components/Loading';

const ReceiptSendMailPreview = lazy(() =>
  import('./ReceiptSendMailPreview').then((module) => ({
    default: module.ReceiptSendMailPreview,
  })),
);
const ReceiptSendMailPdfPreview = lazy(() =>
  import('./ReceiptSendMailPdfPreview').then((module) => ({
    default: module.ReceiptSendMailPdfPreview,
  })),
);

export function ReceiptSendMailPreviewTabs() {
  return (
    <SendMailViewPreviewTabs>
      <Tab
        id={'payment-page'}
        title={'Payment page'}
        panel={
          <Suspense fallback={<ContentLoading />}>
            <ReceiptSendMailPreview />
          </Suspense>
        }
      />
      <Tab
        id="pdf-document"
        title={'PDF document'}
        panel={
          <Suspense fallback={<ContentLoading />}>
            <ReceiptSendMailPdfPreview />
          </Suspense>
        }
      />
    </SendMailViewPreviewTabs>
  );
}
