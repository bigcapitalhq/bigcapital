import classNames from 'classnames';
import React, { useEffect, useState } from 'react';
import intl from 'react-intl-universal';

import '@/style/components/ContentLoading.scss';

/** Quick loads finish within this time, so they never flash a loader. */
const APPEAR_DELAY_MS = 150;
const STRIPE_DELAY_MS = 180;

/** Loaders closer together than this count as one. */
const HANDOVER_MS = 100;

let mountedCount = 0;
let startedAt = 0;
let endedAt = -Infinity;

/**
 * Time since the loading started. A page often shows one loader while its code
 * loads and another while its data does, so the second carries on from the
 * first instead of fading in again.
 */
function useLoadingElapsed() {
  const [elapsed] = useState(() => {
    const now = performance.now();
    if (mountedCount === 0 && now - endedAt > HANDOVER_MS) {
      startedAt = now;
    }
    return now - startedAt;
  });

  useEffect(() => {
    mountedCount += 1;
    return () => {
      mountedCount -= 1;
      endedAt = performance.now();
    };
  }, []);

  return elapsed;
}

interface ContentLoadingProps {
  /** `page` fills the page, `section` sits inside a panel, drawer or dialog. */
  size?: 'page' | 'section';
  className?: string;
}

/**
 * Loading state of a page or a part of it. Use `Spinner` only inside small
 * controls, such as buttons and inputs.
 */
export function ContentLoading({
  size = 'section',
  className,
}: ContentLoadingProps) {
  const elapsed = useLoadingElapsed();

  return (
    <div
      className={classNames(
        'content-loading',
        `content-loading--${size}`,
        className,
      )}
      style={{ animationDelay: `${APPEAR_DELAY_MS - elapsed}ms` }}
      role="status"
      aria-label={intl.get('loading.label') || 'Loading'}
    >
      <svg
        className="content-loading__mark"
        viewBox="0 0 62 45"
        aria-hidden="true"
      >
        <path
          style={{ animationDelay: `${-elapsed}ms` }}
          d="M29.53,6.94l5.35,5.34L5.49,41.67.14,36.33l15.8-15.8Z"
        />
        <path
          style={{ animationDelay: `${STRIPE_DELAY_MS - elapsed}ms` }}
          d="M56,3.16,61.33,8.5,31.94,37.9l-5.35-5.35Z"
        />
      </svg>
    </div>
  );
}
