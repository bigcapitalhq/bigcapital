import { SendViewPreviewHeader } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewHeader';
import { usePaymentReceivedMailSubject } from './_hooks';
import { usePaymentReceivedSendMailBoot } from './PaymentReceivedMailBoot';

/**
 * Shows the payment subject and the draft's current sender and recipients.
 */
export function PaymentReceivedMailPreviewHeader() {
  const subject = usePaymentReceivedMailSubject();
  const { paymentReceivedMailState } = usePaymentReceivedSendMailBoot();

  return (
    <SendViewPreviewHeader
      mailState={paymentReceivedMailState}
      subject={subject}
    />
  );
}
