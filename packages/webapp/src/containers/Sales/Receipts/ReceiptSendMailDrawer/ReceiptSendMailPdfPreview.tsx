import { SendMailViewPreviewPdfIframe } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewPdfIframe';
import { ReceiptSendMailPreviewHeader } from './ReceiptSendMailPreviewHeader';
import { Stack } from '@/components';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { ContentLoading } from '@/components/Loading';
import { useGetSaleReceiptHtml } from '@/hooks/query';

export function ReceiptSendMailPdfPreview() {
  return (
    <Stack spacing={0}>
      <ReceiptSendMailPreviewHeader />

      <Stack px={4} py={6}>
        <ReceiptSendPdfPreviewIframe />
      </Stack>
    </Stack>
  );
}

function ReceiptSendPdfPreviewIframe() {
  const { payload } = useDrawerContext();
  const { data, isLoading } = useGetSaleReceiptHtml(payload?.receiptId);

  if (isLoading) {
    return <ContentLoading />;
  }
  const iframeSrcDoc = data?.htmlContent;

  return <SendMailViewPreviewPdfIframe srcDoc={iframeSrcDoc} />;
}
