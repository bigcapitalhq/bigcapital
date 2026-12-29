import { SendViewPreviewHeader } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewHeader';
import { useSendReceiptMailSubject } from './_hooks';
import { useReceiptSendMailBoot } from './ReceiptSendMailBoot';

/**
 * Shows the receipt subject and the draft's current sender and recipients.
 */
export function ReceiptSendMailPreviewHeader() {
  const subject = useSendReceiptMailSubject();
  const { receiptMailState } = useReceiptSendMailBoot();

  return (
    <SendViewPreviewHeader mailState={receiptMailState} subject={subject} />
  );
}
