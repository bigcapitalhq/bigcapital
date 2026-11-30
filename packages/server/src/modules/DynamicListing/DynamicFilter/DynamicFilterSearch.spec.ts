import { DynamicFilterSearch } from './DynamicFilterSearch';
import { FIELD_TYPE } from './constants';

function createMockModel(
  searchRoles: Array<{
    fieldKey: string;
    comparator: string;
    condition?: string;
  }>,
  fields: Record<string, { column: string; fieldType: string }>,
) {
  return {
    tableName: 'expenses',
    searchRoles,
    relationMappings: {},
    getField: (fieldKey: string) => fields[fieldKey],
  } as any;
}

describe('DynamicFilterSearch', () => {
  const fields = {
    reference_no: { column: 'reference_no', fieldType: FIELD_TYPE.TEXT },
    description: { column: 'description', fieldType: FIELD_TYPE.TEXT },
    amount: { column: 'total_amount', fieldType: FIELD_TYPE.NUMBER },
  };

  it('skips numeric search roles for non-numeric keywords', () => {
    const model = createMockModel(
      [
        { fieldKey: 'reference_no', comparator: 'contains' },
        { condition: 'or', fieldKey: 'description', comparator: 'contains' },
        { condition: 'or', fieldKey: 'amount', comparator: 'equals' },
      ],
      fields,
    );

    const search = new DynamicFilterSearch('Starlink');
    search.setModel(model);
    search.onInitialize();

    expect(search.filterRoles).toEqual([
      {
        fieldKey: 'reference_no',
        comparator: 'contains',
        value: 'Starlink',
        index: 1,
      },
      {
        condition: 'or',
        fieldKey: 'description',
        comparator: 'contains',
        value: 'Starlink',
        index: 2,
      },
    ]);
  });

  it('keeps numeric search roles for numeric keywords', () => {
    const model = createMockModel(
      [
        { fieldKey: 'reference_no', comparator: 'contains' },
        { condition: 'or', fieldKey: 'description', comparator: 'contains' },
        { condition: 'or', fieldKey: 'amount', comparator: 'equals' },
      ],
      fields,
    );

    const search = new DynamicFilterSearch('120.50');
    search.setModel(model);
    search.onInitialize();

    expect(search.filterRoles.map((role) => role.fieldKey)).toEqual([
      'reference_no',
      'description',
      'amount',
    ]);
    expect(search.filterRoles.map((role) => role.index)).toEqual([1, 2, 3]);
  });

  it('re-indexes cleanly when the leading search role is numeric', () => {
    const model = createMockModel(
      [
        { fieldKey: 'amount', comparator: 'equals' },
        { condition: 'or', fieldKey: 'description', comparator: 'contains' },
      ],
      fields,
    );

    const search = new DynamicFilterSearch('Starlink');
    search.setModel(model);
    search.onInitialize();

    expect(search.filterRoles).toEqual([
      {
        condition: 'or',
        fieldKey: 'description',
        comparator: 'contains',
        value: 'Starlink',
        index: 1,
      },
    ]);

    const builder = { where: jest.fn() };
    search.buildQuery()(builder);
    expect(builder.where).toHaveBeenCalledWith(
      'expenses.description',
      'LIKE',
      '%Starlink%',
    );
  });

  it('emits a no-match clause when no search roles apply to the keyword', () => {
    const model = createMockModel(
      [{ fieldKey: 'amount', comparator: 'equals' }],
      fields,
    );

    const search = new DynamicFilterSearch('Starlink');
    search.setModel(model);
    search.onInitialize();

    expect(search.filterRoles).toEqual([]);

    const builder = { whereRaw: jest.fn() };
    search.buildQuery()(builder);
    expect(builder.whereRaw).toHaveBeenCalledWith('1 = 0');
  });
});
