import { submitFeedback, type SubmitFeedbackRequest } from '@bigcapital/sdk-ts';
import { useMutation } from '@tanstack/react-query';
import { useApiFetcher } from '../useRequest';

/**
 * Send feedback once and leave retries to the user with the original draft intact.
 */
export function useSubmitFeedback() {
  const fetcher = useApiFetcher({
    enableCamelCaseTransform: true,
    suppressServerErrorToast: true,
  });

  return useMutation({
    /**
     * Use the authenticated workspace for attribution.
     */
    mutationFn: (feedback: SubmitFeedbackRequest) =>
      submitFeedback(fetcher, feedback),
    // Let an offline request fail immediately so the draft remains editable.
    networkMode: 'always',
    retry: false,
    gcTime: 0,
  });
}
