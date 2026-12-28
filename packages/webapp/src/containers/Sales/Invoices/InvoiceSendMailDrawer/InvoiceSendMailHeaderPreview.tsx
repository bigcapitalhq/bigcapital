import { SendViewPreviewHeader } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewHeader';
import { useSendInvoiceMailSubject } from './_hooks';
import { useInvoiceSendMailBoot } from './InvoiceSendMailContentBoot';
import type { ReactNode } from 'react';
import { Box } from '@/components';

/**
 * Shows the invoice subject and the draft's current sender and recipients.
 */
export function InvoiceSendMailHeaderPreview() {
  const subject = useSendInvoiceMailSubject();
  const { invoiceMailState } = useInvoiceSendMailBoot();

  return (
    <SendViewPreviewHeader mailState={invoiceMailState} subject={subject} />
  );
}

/**
 * Keeps the email header visible for both invoice preview tabs.
 */
export function InvoiceSendMailPreviewWithHeader({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Box>
      <InvoiceSendMailHeaderPreview />
      <Box>{children}</Box>
    </Box>
  );
}
