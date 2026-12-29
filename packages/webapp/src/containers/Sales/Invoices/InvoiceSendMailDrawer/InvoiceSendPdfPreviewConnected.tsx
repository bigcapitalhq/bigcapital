import { SendMailViewPreviewPdfIframe } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewPdfIframe';
import { InvoiceSendMailPreviewWithHeader } from './InvoiceSendMailHeaderPreview';
import { Stack } from '@/components';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { ContentLoading } from '@/components/Loading';
import { useInvoiceHtml } from '@/hooks/query';

export function InvoiceSendPdfPreviewConnected() {
  return (
    <InvoiceSendMailPreviewWithHeader>
      <Stack px={4} py={6}>
        <InvoiceSendPdfPreviewIframe />
      </Stack>
    </InvoiceSendMailPreviewWithHeader>
  );
}

function InvoiceSendPdfPreviewIframe() {
  const { payload } = useDrawerContext();
  const { data, isLoading } = useInvoiceHtml(payload?.invoiceId);

  if (isLoading) {
    return <ContentLoading />;
  }
  const iframeSrcDoc = data;

  return <SendMailViewPreviewPdfIframe srcDoc={iframeSrcDoc} />;
}
