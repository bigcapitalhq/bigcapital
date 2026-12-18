import { get } from 'lodash';

type Accessor = string | ((item: any) => any) | undefined;

const getAccessor = (accessor: Accessor, item: any, fallback: string) =>
  typeof accessor === 'function'
    ? accessor(item)
    : get(item, accessor || fallback);

/**
 * Finds the item whose value is the selected value.
 */
export function findSelectedItem<T>(
  items: T[] | undefined,
  valueAccessor: Accessor,
  value: unknown,
): T | undefined {
  if (value === null || value === undefined) return undefined;
  return (items || []).find(
    (item) => getAccessor(valueAccessor, item, 'value') === value,
  );
}

const normalizeName = (text: unknown) =>
  typeof text === 'string' ? text.trim().toLowerCase() : '';

/**
 * Wraps `createNewItemFromQuery` so that a query naming an existing item
 * (case-insensitive, trimmed) returns that item. Blueprint hides the
 * "Create" row when the created item equals a listed item, so Enter then
 * picks the existing item instead of creating a duplicate.
 */
export function withExistingItemMatch<T>(
  createNewItemFromQuery: ((query: string) => T) | undefined,
  items: T[] | undefined,
  textAccessor: Accessor,
): ((query: string) => T) | undefined {
  if (!createNewItemFromQuery) return createNewItemFromQuery;

  return (query: string) => {
    const name = normalizeName(query);
    const existing = (items || []).find(
      (item) => normalizeName(getAccessor(textAccessor, item, 'text')) === name,
    );
    return existing ?? createNewItemFromQuery(query);
  };
}
