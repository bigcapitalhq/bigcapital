import { findSelectedItem, withExistingItemMatch } from '../selectUtils';

type Account = { id?: number; name: string };

const accounts: Account[] = [
  { id: 1, name: 'Office Supplies' },
  { id: 2, name: 'Bank Fees' },
];
const createAccount = (query: string): Account => ({
  id: undefined,
  name: query,
});

describe('findSelectedItem', () => {
  it('finds the item with the selected value', () => {
    expect(findSelectedItem(accounts, 'id', 2)).toBe(accounts[1]);
  });

  it('returns undefined when nothing is selected', () => {
    expect(findSelectedItem(accounts, 'id', null)).toBeUndefined();
    expect(findSelectedItem(accounts, 'id', undefined)).toBeUndefined();
  });

  it('accepts a function accessor and the default accessor', () => {
    expect(findSelectedItem(accounts, (item) => item.id, 1)).toBe(accounts[0]);
    expect(findSelectedItem([{ value: 'a' }], undefined, 'a')).toEqual({
      value: 'a',
    });
  });
});

describe('withExistingItemMatch', () => {
  const create = withExistingItemMatch(createAccount, accounts, 'name')!;

  it('returns the existing item for a name that is already listed', () => {
    expect(create('Bank Fees')).toBe(accounts[1]);
    expect(create('  bank fees ')).toBe(accounts[1]);
  });

  it('creates a new item for a new name', () => {
    expect(create('Postage')).toEqual({ id: undefined, name: 'Postage' });
  });

  it('leaves a missing createNewItemFromQuery as is', () => {
    expect(withExistingItemMatch(undefined, accounts, 'name')).toBeUndefined();
  });
});
