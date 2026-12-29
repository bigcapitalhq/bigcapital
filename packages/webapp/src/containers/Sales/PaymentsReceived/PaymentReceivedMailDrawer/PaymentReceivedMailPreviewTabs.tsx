import { Tab } from '@blueprintjs/core';
import { lazy, Suspense } from 'react';
import { SendMailViewPreviewTabs } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewTabs';
import { ContentLoading } from '@/components/Loading';

const PaymentReceivedMailPreviewReceipt = lazy(() =>
  import('./PaymentReceivedMailPreviewReceipt').then((module) => ({
    default: module.PaymentReceivedMailPreviewReceipt,
  })),
);
const PaymentReceivedSendMailPreviewPdf = lazy(() =>
  import('./PaymentReceivedMailPreviewPdf').then((module) => ({
    default: module.PaymentReceivedSendMailPreviewPdf,
  })),
);

export function PaymentReceivedSendMailPreview() {
  return (
    <SendMailViewPreviewTabs>
      <Tab
        id={'payment-page'}
        title={'Payment page'}
        panel={
          <Suspense fallback={<ContentLoading />}>
            <PaymentReceivedMailPreviewReceipt />
          </Suspense>
        }
      />
      <Tab
        id="pdf-document"
        title={'PDF document'}
        panel={
          <Suspense fallback={<ContentLoading />}>
            <PaymentReceivedSendMailPreviewPdf />
          </Suspense>
        }
      />
    </SendMailViewPreviewTabs>
  );
}
