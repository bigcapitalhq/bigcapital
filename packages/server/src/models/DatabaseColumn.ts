import type { Knex } from 'knex';
import { snakeCase } from 'lodash';
import { fn } from 'objection';
import { BaseModel } from './Model';

/** Read-only metadata for migrations that roll out independently to each workspace. */
export class DatabaseColumn extends BaseModel {
  columnName: string;
  numericScale: number | null;

  /**
   * Identifies the MariaDB catalog of columns across schemas.
   */
  static get tableName() {
    return 'information_schema.columns';
  }

  /**
   * Identifies one column without assuming that metadata rows have numeric IDs.
   */
  static get idColumn() {
    return ['tableSchema', 'tableName', 'columnName'];
  }

  /**
   * Looks up a mapped property in the current connection's database, including inside a transaction.
   */
  static findColumn(
    model: typeof BaseModel,
    column: string,
    trx?: Knex.Transaction,
  ) {
    return this.query(trx)
      .select('columnName', 'numericScale')
      .findOne({
        tableSchema: fn('DATABASE'),
        tableName: model.tableName.toUpperCase(),
        columnName: snakeCase(column).toUpperCase(),
      });
  }
}
