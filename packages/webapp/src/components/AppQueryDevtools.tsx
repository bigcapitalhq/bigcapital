import { ReactQueryDevtools } from '@tanstack/react-query-devtools';

export function AppQueryDevtools() {
  if (
    import.meta.env.VITE_REACT_QUERY_DEVTOOLS === 'false' ||
    navigator.webdriver
  ) {
    return null;
  }

  return <ReactQueryDevtools initialIsOpen buttonPosition="bottom-left" />;
}
