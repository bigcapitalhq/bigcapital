import knex, { Knex } from 'knex';
import { ItemCategory } from '@/modules/ItemCategories/models/ItemCategory.model';
import { InventoryAdjustment } from '@/modules/InventoryAdjutments/models/InventoryAdjustment';
import { DynamicFilter } from './DynamicFilter';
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

describe('table keyword search', () => {
  let db: Knex;

  beforeAll(() => {
    db = knex({ client: 'mysql2' });
  });

  afterAll(async () => {
    await db.destroy();
  });

  it.each([
    { model: ItemCategory, columns: ['name', 'description'] },
    {
      model: InventoryAdjustment,
      columns: ['reference_no', 'reason', 'description'],
    },
  ])(
    'searches $model.tableName using bound values and grouped alternatives',
    ({ model, columns }) => {
      const keyword = "search' OR 1=1 --";
      const filter = new DynamicFilter(model);
      filter.setFilter(new DynamicFilterSearch(keyword));
      const query = db(model.tableName).where('id', 101);
      filter.buildQuery()(query);
      const { sql, bindings } = query.toSQL();

      expect(sql).not.toContain(keyword);
      expect(bindings).toContain(101);
      expect(
        bindings.filter((binding) => binding === `%${keyword}%`),
      ).toHaveLength(columns.length);
      for (const column of columns) {
        expect(sql.toLowerCase()).toContain(`\`${column}\` like ?`);
      }
      expect(sql.toLowerCase()).toContain(' or ');
      expect(sql.toLowerCase()).toContain('and (');
    },
  );
});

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
