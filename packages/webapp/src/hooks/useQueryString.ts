import * as qs from 'qs';
import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useHistory, useLocation } from 'react-router-dom';

export type QueryStringResult = [
  Record<string, any>,
  Dispatch<SetStateAction<Record<string, any>>>,
];

type NavigateCallback = (
  pathnameWithParams: string,
  pathname: string,
  stringifedParams: string,
) => void;

type ParseOptions = {
  parseNumbers?: boolean;
  parseBooleans?: boolean;
  [key: string]: any;
};

type StringifyOptions = Record<string, unknown>;

const defaultParseOptions: ParseOptions = {};

/**
 * Checks if a string represents a number (including negatives, decimals, scientific notation)
 */
const isNumber = (val: string): boolean => {
  return !isNaN(parseFloat(val)) && isFinite(Number(val)) && val !== '';
};

/**
 * Checks if a string represents a boolean
 */
const isBoolean = (val: string): boolean => {
  return val === 'false' || val === 'true';
};

/**
 * Custom decoder for qs to parse numbers and booleans
 * Based on query-types library approach: https://github.com/xpepermint/query-types
 */
const createDecoder = (parseNumbers: boolean, parseBooleans: boolean) => {
  return (
    str: string,
    defaultDecoder?: any,
    charset?: string,
    type?: 'key' | 'value',
  ) => {
    // Only decode values, not keys
    if (type === 'key') {
      return defaultDecoder
        ? defaultDecoder(str, defaultDecoder, charset)
        : str;
    }

    // First decode using default decoder
    const decoded = defaultDecoder
      ? defaultDecoder(str, defaultDecoder, charset)
      : decodeURIComponent(str);

    // Handle empty strings and undefined
    if (typeof decoded === 'undefined' || decoded === '') {
      return null;
    }

    // Parse booleans first (before numbers, as 'true'/'false' are strings)
    if (parseBooleans && isBoolean(decoded)) {
      return decoded === 'true';
    }

    // Parse numbers if enabled (handles integers, decimals, negatives, scientific notation)
    if (parseNumbers && isNumber(decoded)) {
      return Number(decoded);
    }

    return decoded;
  };
};

function getParseConfig(parseOptions: ParseOptions = defaultParseOptions) {
  const {
    parseNumbers = false,
    parseBooleans = false,
    ...qsParseOptions
  } = parseOptions;

  return {
    ...qsParseOptions,
    ...(parseNumbers || parseBooleans
      ? {
          decoder: createDecoder(parseNumbers, parseBooleans),
        }
      : {}),
  };
}

/**
 * Query string.
 * @param {Location} location
 * @param {NavigateCallback} navigate
 * @param {ParseOptions} parseOptions
 * @param {StringifyOptions} stringifyOptions
 * @returns {QueryStringResult}
 */
export function useQueryString(
  location: Location,
  navigate: NavigateCallback,
  parseOptions?: ParseOptions,
  stringifyOptions?: StringifyOptions,
): QueryStringResult {
  const isFirst = useRef(true);

  const [state, setState] = useState(
    qs.parse(location.search.substring(1), getParseConfig(parseOptions)),
  );

  useEffect((): void => {
    if (isFirst.current) {
      isFirst.current = false;
    } else {
      const pathname = location.pathname;
      const stringifedParams = qs.stringify(state, stringifyOptions);
      const pathnameWithParams = pathname + '?' + stringifedParams;

      navigate(pathnameWithParams, pathname, stringifedParams);
    }
  }, [state]);

  const setQuery: typeof setState = (values): void => {
    const nextState = typeof values === 'function' ? values(state) : values;
    setState(
      (state: Record<string, any>): Record<string, any> => ({
        ...state,
        ...nextState,
      }),
    );
  };

  return [state, setQuery];
}

/**
 * Reads query parameters from the current route and merges updates into the URL.
 */
export const useAppQueryString = (
  navigate?: NavigateCallback,
  parseOptions: ParseOptions = defaultParseOptions,
): QueryStringResult => {
  const history = useHistory();
  const { search } = useLocation();
  const parseConfig = useMemo(
    () =>
      getParseConfig({
        parseNumbers: true,
        parseBooleans: true,
        ...parseOptions,
      }),
    [parseOptions],
  );
  const query = useMemo(
    () => qs.parse(search.substring(1), parseConfig),
    [search, parseConfig],
  );

  const setQuery = useCallback<QueryStringResult[1]>(
    (values) => {
      const { pathname, search, hash, state } = history.location;
      const currentQuery = qs.parse(search.substring(1), parseConfig);
      const currentSearch = qs.stringify(currentQuery);
      const updates =
        typeof values === 'function' ? values(currentQuery) : values;
      const nextSearch = qs.stringify({ ...currentQuery, ...updates });

      if (nextSearch === currentSearch) {
        return;
      }
      history.push({ pathname, search: nextSearch, hash, state });
      navigate?.(`${pathname}?${nextSearch}`, pathname, nextSearch);
    },
    [history, navigate, parseConfig],
  );

  return [query, setQuery];
};
