import { DynamicListService } from '../DynamicListing/DynamicList.service';
import { DynamicListCustomView } from '../DynamicListing/DynamicListCustomView.service';
import { DynamicListFilterRoles } from '../DynamicListing/DynamicListFilterRoles.service';
import { DynamicListSearch } from '../DynamicListing/DynamicListSearch.service';
import { DynamicListSortBy } from '../DynamicListing/DynamicListSortBy.service';
import { TransformerInjectable } from '../Transformer/TransformerInjectable.service';
import { IAccountsStructureType } from './Accounts.types';
import { GetAccountsService } from './GetAccounts.service';
import { Account } from './models/Account.model';

const accounts = [
  { id: 1, name: 'Loans', parentAccountId: null },
  { id: 2, name: 'Business', parentAccountId: 1 },
  { id: 3, name: 'Loan Draw 17', parentAccountId: 2 },
  { id: 4, name: 'Draw 18', parentAccountId: 2 },
  { id: 5, name: 'Fees', parentAccountId: 2 },
];

/**
 * Uses the real account filters and graph with a fixed set of query results.
 */
function createService(matchingIds: number[]) {
  const matches = accounts.filter(({ id }) => matchingIds.includes(id));
  class TestAccount extends Account {
    static query = jest.fn().mockReturnValue({ onBuild: async () => matches });
  }
  const dynamicList = new DynamicListService(
    new DynamicListFilterRoles(),
    new DynamicListSearch(),
    new DynamicListSortBy(),
    new DynamicListCustomView(),
  );
  const transformer = new TransformerInjectable(
    { getTenant: async () => ({ metadata: { baseCurrency: 'USD' } }) } as never,
    { t: (key: string) => key } as never,
  );
  return new GetAccountsService(
    dynamicList,
    transformer,
    {
      getDependencyGraph: async () => Account.toDependencyGraph(accounts),
    } as never,
    () => TestAccount,
  );
}

describe('GetAccountsService', () => {
  it('groups matching sub-accounts under their shared ancestors without unrelated siblings', async () => {
    const result = await createService([3, 4]).getAccountsList({
      searchKeyword: 'Draw',
    });

    expect(result.accounts).toMatchObject([
      {
        id: 1,
        accountLevel: 1,
        children: [
          {
            id: 2,
            accountLevel: 2,
            children: [
              { id: 3, accountLevel: 3 },
              { id: 4, accountLevel: 3 },
            ],
          },
        ],
      },
    ]);
  });

  it('includes each ancestor once in flat search results even if it also matched', async () => {
    const result = await createService([1, 3]).getAccountsList({
      searchKeyword: 'Loan',
      structure: IAccountsStructureType.Flat,
    });

    expect(result.accounts).toMatchObject([
      { id: 1, flattenName: 'Loans' },
      { id: 2, flattenName: 'Loans: Business' },
      { id: 3, flattenName: 'Loans: Business: Loan Draw 17' },
    ]);
  });

  const filterRoles = [
    { fieldKey: 'name', comparator: 'contains', value: '17' },
  ];

  it.each([
    { stringifiedFilterRoles: JSON.stringify(filterRoles) },
    { filterRoles },
    { onlyInactive: true },
    { viewSlug: 'liabilities' },
  ])('includes the full parent path for filter %j', async (filter) => {
    const result = await createService([3]).getAccountsList(filter);
    expect(result.accounts).toMatchObject([
      { id: 1, children: [{ id: 2, children: [{ id: 3, accountLevel: 3 }] }] },
    ]);
  });

  it('leaves the chart unchanged when only sorting is active', async () => {
    const result = await createService([3]).getAccountsList({
      stringifiedFilterRoles: '[]',
      columnSortBy: 'name',
    });
    expect(result.accounts).toMatchObject([{ id: 3, accountLevel: 1 }]);
  });
});
