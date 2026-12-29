import { SendViewPreviewHeader } from '../SendMailViewDrawer/SendMailViewPreviewHeader';
import { useEstimateSendMailBoot } from './EstimateSendMailBoot';
import { useSendEstimateMailSubject } from './hooks';

/**
 * Shows the estimate subject and the draft's current sender and recipients.
 */
export function EstimateSendMailPreviewHeader() {
  const subject = useSendEstimateMailSubject();
  const { estimateMailState } = useEstimateSendMailBoot();

  return (
    <SendViewPreviewHeader mailState={estimateMailState} subject={subject} />
  );
}
