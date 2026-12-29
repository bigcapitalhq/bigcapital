import { Tab } from '@blueprintjs/core';
import { lazy } from 'react';
import { Suspense } from 'react';
import { SendMailViewPreviewTabs } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewTabs';
import { ContentLoading } from '@/components/Loading';

const CreditNoteSendPdfPreviewConnected = lazy(() =>
  import('./CreditNoteSendPdfPreviewConnected').then((module) => ({
    default: module.CreditNoteSendPdfPreviewConnected,
  })),
);
const CreditNoteSendMailReceiptPreview = lazy(() =>
  import('./CreditNoteSendMailReceiptPreview').then((module) => ({
    default: module.CreditNoteSendMailReceiptPreview,
  })),
);

export function CreditNoteSendMailPreviewTabs() {
  return (
    <SendMailViewPreviewTabs>
      <Tab
        id={'email-preview'}
        title={'Email preview'}
        panel={
          <Suspense fallback={<ContentLoading />}>
            <CreditNoteSendMailReceiptPreview />
          </Suspense>
        }
      />
      <Tab
        id="pdf-document"
        title={'PDF document'}
        panel={
          <Suspense fallback={<ContentLoading />}>
            <CreditNoteSendPdfPreviewConnected />
          </Suspense>
        }
      />
    </SendMailViewPreviewTabs>
  );
}
