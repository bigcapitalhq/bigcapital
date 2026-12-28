import { Tooltip } from '@blueprintjs/core';
import { useField } from 'formik';
import intl from 'react-intl-universal';
import styles from './FeedbackDialog.module.scss';
import type { SubmitFeedbackRequest } from '@bigcapital/sdk-ts';

const FACES = [
  {
    rating: 1,
    label: 'terrible',
    path: 'm7 8 3 1.5m7-1.5-3 1.5M9 11v.5m6-.5v.5M8.5 17q3.5-5 7 0',
  },
  {
    rating: 2,
    label: 'poor',
    path: 'M9 9.5v1m6-1v1M9 16q3-3 6 0',
  },
  {
    rating: 3,
    label: 'good',
    path: 'M9 9.5v1m6-1v1M8.5 14q3.5 4.5 7 0',
  },
  {
    rating: 4,
    label: 'great',
    path: 'M7 10q1.5-3 3 0m4 0q1.5-3 3 0M8 13h8a4 4 0 0 1-8 0Z',
  },
] as const;

interface FeedbackRatingProps {
  name: string;
  disabled: boolean;
}

/**
 * Show compact, keyboard-accessible faces without adding visible text to the footer.
 */
export function FeedbackRating({ name, disabled }: FeedbackRatingProps) {
  const [{ value }, , { setValue }] =
    useField<SubmitFeedbackRequest['rating']>(name);

  /**
   * Label the button and its tooltip with the same localized sentiment.
   */
  function renderFace({ rating, label, path }: (typeof FACES)[number]) {
    const description = intl.get(`feedback.ratings.${label}`);

    /**
     * Select this face without submitting the form, or clear it by choosing it twice.
     */
    function selectFace() {
      setValue(value === rating ? undefined : rating);
    }

    return (
      <Tooltip key={rating} content={description} disabled={disabled} compact>
        <button
          type="button"
          className={styles.face}
          data-rating={rating}
          aria-label={description}
          aria-pressed={value === rating}
          disabled={disabled}
          onClick={selectFace}
        >
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <path d={path} />
          </svg>
        </button>
      </Tooltip>
    );
  }

  return (
    <div
      className={styles.rating}
      role="group"
      aria-label={intl.get('feedback.rating')}
    >
      {FACES.map(renderFace)}
    </div>
  );
}
