import React, { useEffect, useState } from 'react';
import intl from 'react-intl-universal';

/** How long to wait before offering to reload the page. */
const SLOW_LOADING_MS = 15_000;

/**
 * Full-screen loading screen, shown while the app is starting.
 *
 * `index.html` shows the same markup before any script runs, and holds the
 * styles and the logo for both, so the screen stays still while React starts.
 */
export function AppLoading() {
  const [isSlow, setIsSlow] = useState(false);

  // Continues the bar from where the previous loading screen left it.
  const [animationDelay] = useState(() => `-${performance.now() % 1400}ms`);

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_LOADING_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="app-loading" role="status">
      <svg className="app-loading__logo" aria-hidden="true">
        <use href="#app-loading-logo" />
      </svg>
      <div className="app-loading__track">
        <div className="app-loading__bar" style={{ animationDelay }} />
      </div>
      <span className="app-loading__label">
        {/* The translations may still be loading. */}
        {intl.get('loading.label') || 'Loading'}
      </span>

      {isSlow && (
        <div className="app-loading__slow">
          {intl.get('loading.slow') || 'This is taking longer than usual.'}{' '}
          <button type="button" onClick={() => window.location.reload()}>
            {intl.get('loading.reload') || 'Reload'}
          </button>
        </div>
      )}
    </div>
  );
}
