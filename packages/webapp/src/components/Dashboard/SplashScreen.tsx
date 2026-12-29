import { Button, NonIdealState } from '@blueprintjs/core';
import { useLayoutEffect } from 'react';

/**
 * Keeps the initial HTML logo visible across loading steps so it can fade over the ready app.
 */
export function SplashScreen() {
  useLayoutEffect(() => {
    const splash = document.getElementById('splash-screen');
    splash?.removeAttribute('aria-hidden');

    // A subsequent loading step restores the splash before the browser paints.
    return () => splash?.setAttribute('aria-hidden', 'true');
  }, []);

  return null;
}

/**
 * Restarts the app so the browser can fetch fresh assets and data.
 */
function reloadApp() {
  window.location.reload();
}

/**
 * Offers recovery even when the translation bundle itself failed to load.
 */
export function AppBootError() {
  const isArabic = document.documentElement.lang === 'ar';
  return (
    <div className="app-boot-error" role="alert">
      <NonIdealState
        title={isArabic ? 'تعذر تحميل Bigcapital' : 'Bigcapital couldn’t load'}
        action={
          <Button intent="primary" onClick={reloadApp}>
            {isArabic ? 'إعادة المحاولة' : 'Try again'}
          </Button>
        }
      />
    </div>
  );
}
