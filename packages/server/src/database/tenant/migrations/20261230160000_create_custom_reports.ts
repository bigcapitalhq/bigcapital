import type { Knex } from 'knex';

/** Store reusable report settings in the owning organization. */
export async function up(knex: Knex) {
  await knex.schema.createTable(
    'custom_reports',
    /** Index both sources of visible reports. */
    (table) => {
      table.increments('id');
      table.string('name').notNullable();
      table.text('description').notNullable();
      table.string('report_type', 100).notNullable();
      table.json('configuration').notNullable();
      table
        .integer('configuration_version')
        .unsigned()
        .notNullable()
        .defaultTo(1);
      table.string('visibility', 20).notNullable().defaultTo('private').index();
      table
        .integer('created_by')
        .unsigned()
        .notNullable()
        .index()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.timestamps(false, true);
    },
  );
}

/** Remove saved configurations without affecting financial data. */
export async function down(knex: Knex) {
  await knex.schema.dropTable('custom_reports');
}
