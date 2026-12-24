import knex, { Knex } from 'knex';
import { ItemCategory } from '@/modules/ItemCategories/models/ItemCategory.model';
import { InventoryAdjustment } from '@/modules/InventoryAdjutments/models/InventoryAdjustment';
import { DynamicFilter } from './DynamicFilter';
import { DynamicFilterSearch } from './DynamicFilterSearch';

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
