import { SendViewPreviewHeader } from '../../Estimates/SendMailViewDrawer/SendMailViewPreviewHeader';
import { useCreditNoteSendMailBoot } from './CreditNoteSendMailBoot';
import { useSendCreditNoteMailSubject } from './hooks';

/**
 * Shows the credit note subject and the draft's current sender and recipients.
 */
export function CreditNoteSendMailPreviewHeader() {
  const subject = useSendCreditNoteMailSubject();
  const { creditNoteMailState } = useCreditNoteSendMailBoot();

  return (
    <SendViewPreviewHeader mailState={creditNoteMailState} subject={subject} />
  );
}
