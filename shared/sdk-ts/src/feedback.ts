import type { ApiFetcher } from './fetch-utils';
import type { OpForPath, OpRequestBody } from './utils';

const FEEDBACK_PATH = '/api/feedback';

export type SubmitFeedbackRequest = OpRequestBody<
  OpForPath<typeof FEEDBACK_PATH, 'post'>
>;

/**
 * Submit one product feedback message with an optional face rating.
 */
export async function submitFeedback(
  fetcher: ApiFetcher,
  feedback: SubmitFeedbackRequest,
): Promise<void> {
  const post = fetcher.path(FEEDBACK_PATH).method('post').create();
  await post(feedback);
}
