// @ts-nocheck
import { find } from 'lodash';
import moment from 'moment';
import React from 'react';
import intl from 'react-intl-universal';
import rtlDetect from 'rtl-detect';
import { setLocale } from 'yup';
import { AppIntlProvider } from './AppIntlProvider';
import { AppBootError, SplashScreen } from './Dashboard/SplashScreen';

const SUPPORTED_LOCALES = [
  { name: 'English', value: 'en' },
  { name: 'العربية', value: 'ar' },
];

/**
 * Retrieve the current local.
 */
function getCurrentLocal() {
  let currentLocale = intl.determineLocale({
    urlLocaleKey: 'lang',
    cookieLocaleKey: 'locale',
    localStorageLocaleKey: 'lang',
  });
  if (!find(SUPPORTED_LOCALES, { value: currentLocale })) {
    currentLocale = 'en';
  }
  return currentLocale;
}

/**
 * Loads the localization data of the given locale.
 */
async function loadLocales(currentLocale) {
  return await import(`../lang/${currentLocale}/index.json`).then(
    (module) => module.default,
  );
}

/**
 * Loads the localization data of yup validation library.
 */
async function loadYupLocales(currentLocale) {
  return await import(`../lang/${currentLocale}/locale.tsx`).then(
    (module) => module.locale,
  );
}

/**
 * Dynamically loads the moment.js locale bundle for the given locale.
 */
async function loadMomentLocale(currentLocale) {
  if (currentLocale === 'ar') {
    // Use the ES module locale so Vite loads it into the app's Moment instance.
    await import('moment/dist/locale/ar-ly');
  }
}

/**
 * Modifies the html document direction to RTl if it was rtl-language.
 */
function useDocumentDirectionModifier(locale, isRTL) {
  React.useEffect(() => {
    if (isRTL) {
      const htmlDocument = document.querySelector('html');
      htmlDocument.setAttribute('dir', 'rtl');
      htmlDocument.setAttribute('lang', locale);
    }
  }, [isRTL, locale]);
}

/**
 * Maps the application's Arabic locale to Moment's Libyan Arabic bundle.
 */
function transformMomentLocale(currentLocale) {
  return currentLocale === 'ar' ? 'ar-ly' : currentLocale;
}

/**
 * Loads application and Yup locales together before showing the first route.
 */
async function initializeLocales(currentLocale) {
  const [messages, validation] = await Promise.all([
    // Loads the application's locale data file.
    loadLocales(currentLocale),
    // Loads Yup localization for the given locale.
    loadYupLocales(currentLocale),
    loadMomentLocale(currentLocale),
  ]);
  await intl.init({ currentLocale, locales: { [currentLocale]: messages } });
  setLocale(validation);
  moment.locale(transformMomentLocale(currentLocale));
}

/**
 * Application Intl loader.
 */
export function AppIntlLoader({ children }) {
  // Retrieve the current locale.
  const currentLocale = getCurrentLocal();

  // Determines the document direction based on the given locale.
  const isRTL = rtlDetect.isRtlLang(currentLocale);

  // Modifies the html document direction
  useDocumentDirectionModifier(currentLocale, isRTL);

  // Track both application and validation locales with a single splash screen.
  const [status, setStatus] = React.useState('loading');

  React.useEffect(() => {
    let active = true;
    /**
     * Loads application locales and reports a failed download instead of waiting indefinitely.
     */
    async function load() {
      try {
        await initializeLocales(currentLocale);
        if (active) setStatus('ready');
      } catch {
        if (active) setStatus('error');
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [currentLocale]);

  // Show the splash until both sets of locales have loaded.
  if (status === 'loading') return <SplashScreen />;
  if (status === 'error') return <AppBootError />;

  return (
    <AppIntlProvider currentLocale={currentLocale} isRTL={isRTL}>
      {children}
    </AppIntlProvider>
  );
}
