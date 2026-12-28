import {
  Button,
  DialogBody,
  DialogFooter,
  Intent,
  MenuItem,
} from '@blueprintjs/core';
import { Form, Formik, useFormikContext, type FormikHelpers } from 'formik';
import intl from 'react-intl-universal';
import * as Yup from 'yup';
import styles from './FeedbackDialog.module.scss';
import { FeedbackRating } from './FeedbackRating';
import type { SubmitFeedbackRequest } from '@bigcapital/sdk-ts';
import type { ItemRenderer } from '@blueprintjs/select';
import type { KeyboardEvent } from 'react';
import { FSelect, FTextArea } from '@/components/Forms';
import useAutofocus from '@/hooks/useAutofocus';

type FeedbackTopic = SubmitFeedbackRequest['topic'];
type FeedbackDraft = Omit<SubmitFeedbackRequest, 'topic'> & {
  topic: FeedbackTopic | '';
};

interface FeedbackFormProps {
  onSubmit: (feedback: SubmitFeedbackRequest) => Promise<void>;
}

interface TopicOption {
  value: FeedbackTopic;
  text: string;
}

const initialValues: FeedbackDraft = { topic: '', message: '' };
const MAX_MESSAGE_LENGTH = 2000;
const TOPICS: FeedbackTopic[] = [
  'bug_report',
  'feature_request',
  'improvement',
  'praise',
  'other',
];
const validationSchema = Yup.object({
  topic: Yup.string().oneOf(TOPICS).required(),
  message: Yup.string().trim().required().max(MAX_MESSAGE_LENGTH),
});

/**
 * Close the topic menu on Escape without dismissing the feedback draft.
 */
function handleTopicKeyDown(event: KeyboardEvent<HTMLElement>) {
  const { currentTarget, key } = event;
  if (
    key === 'Escape' &&
    currentTarget.getAttribute('aria-expanded') === 'true'
  ) {
    event.preventDefault();
    event.stopPropagation();
    currentTarget.click();
  }
}

/**
 * Collect a topic, a message, and an optional rating in one submission.
 */
export function FeedbackForm({ onSubmit }: FeedbackFormProps) {
  const topics = TOPICS.map(
    /**
     * Render a translated topic while keeping the submitted value locale-independent.
     */
    (value) => ({ value, text: intl.get(`feedback.topics.${value}`) }),
  );

  /**
   * Keep all fields intact when the user needs to retry.
   */
  async function handleSubmit(
    { topic, message, rating }: FeedbackDraft,
    { setStatus }: FormikHelpers<FeedbackDraft>,
  ) {
    if (!topic) return;
    setStatus(undefined);
    try {
      await onSubmit({ topic, message: message.trim(), rating });
    } catch {
      setStatus(intl.get('feedback.error'));
    }
  }

  return (
    <Formik
      initialValues={initialValues}
      validationSchema={validationSchema}
      validateOnMount
      onSubmit={handleSubmit}
    >
      <FeedbackFormContent topics={topics} />
    </Formik>
  );
}

/**
 * Bind the feedback fields to Formik and update the topic prompt without clearing the draft.
 */
function FeedbackFormContent({ topics }: { topics: TopicOption[] }) {
  const { values, status, isSubmitting, isValid, dirty } =
    useFormikContext<FeedbackDraft>();
  const topicRef = useAutofocus<HTMLButtonElement>();
  const topicLabel = intl.get('feedback.topic');
  const topicPlaceholder = intl.get('feedback.select_topic');
  const selectedTopic = topics.find(
    /**
     * Use the displayed option text as the button's accessible description.
     */
    ({ value }) => value === values.topic,
  );

  // Disabling Send during submission moves focus outside the dialog on failure.
  const sendRef = useAutofocus<HTMLButtonElement>(!!status && !isSubmitting);

  /**
   * Keep the chosen topic marked while the keyboard highlight moves through the list.
   */
  const topicOption: ItemRenderer<TopicOption> = (
    { value, text },
    { handleClick, handleFocus, id, modifiers, ref },
  ) => (
    <MenuItem
      key={value}
      id={id}
      ref={ref}
      roleStructure="listoption"
      active={modifiers.active}
      selected={value === values.topic}
      text={text}
      onClick={handleClick}
      onFocus={handleFocus}
    />
  );

  return (
    <Form data-testId="feedback-dialog" aria-busy={isSubmitting}>
      <DialogBody>
        <FSelect<TopicOption>
          name="topic"
          items={topics}
          itemsEqual="value"
          itemRenderer={topicOption}
          // Let Blueprint manage the keyboard highlight independently of Formik's value.
          activeItem={undefined}
          filterable={false}
          placeholder={topicPlaceholder}
          menuProps={{ 'aria-label': topicLabel }}
          popoverProps={{ minimal: true, matchTargetWidth: true }}
          popoverTargetProps={{
            'aria-label': topicLabel,
            'aria-required': true,
            onKeyDown: handleTopicKeyDown,
          }}
          buttonProps={{
            id: 'feedback-topic',
            ref: topicRef,
            type: 'button',
            size: 'large',
            fill: true,
            alignText: 'start',
            'aria-label': topicLabel,
            'aria-description': selectedTopic?.text ?? topicPlaceholder,
          }}
          disabled={isSubmitting}
        />
        <div className={styles.message}>
          <FTextArea
            id="feedback-message"
            name="message"
            aria-label={intl.get('feedback.message')}
            rows={4}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder={intl.get(
              `feedback.prompts.${values.topic || 'other'}`,
            )}
            disabled={isSubmitting}
            required
            fill
          />
          <span aria-hidden="true" dir="ltr">
            {intl.get('feedback.counter', {
              count: values.message.length,
              limit: MAX_MESSAGE_LENGTH,
            })}
          </span>
        </div>
        {status && (
          <p className={styles.error} role="alert">
            {status}
          </p>
        )}
      </DialogBody>
      <DialogFooter
        className={styles.footer}
        actions={
          <Button
            type="submit"
            ref={sendRef}
            intent={Intent.PRIMARY}
            disabled={!dirty || !isValid || isSubmitting}
            loading={isSubmitting}
            aria-label={intl.get('feedback.send')}
          >
            <span className={styles.send}>{intl.get('feedback.send')}</span>
            <span className={styles.sendShort}>
              {intl.get('feedback.send_short')}
            </span>
          </Button>
        }
      >
        <FeedbackRating name="rating" disabled={isSubmitting} />
      </DialogFooter>
    </Form>
  );
}
