import type { Knex } from 'knex';

interface StoredTemplateEntry {
  accountId: number;
  side: 'debit' | 'credit';
  amount?: number;
  note?: string;
}

interface StoredTemplate {
  id: number;
  entries: StoredTemplateEntry[] | string | null;
}

/**
 * Moves the manual journal template entries from the JSON column into a
 * dedicated table, mirroring the way journal entries are stored elsewhere.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('manual_journal_templates_entries', (table) => {
    table.increments('id');

    table
      .integer('manual_journal_template_id')
      .unsigned()
      .notNullable()
      .index('mjt_entries_template_index');

    table.integer('index').unsigned().notNullable().defaultTo(1);
    table.enum('side', ['debit', 'credit']).notNullable();
    table.decimal('amount', 13, 3).nullable();
    table.string('note', 255).nullable();

    table
      .integer('account_id')
      .unsigned()
      .notNullable()
      .index('mjt_entries_account_index');

    table
      .foreign('manual_journal_template_id', 'fk_mjt_entries_template')
      .references('manual_journal_templates.id')
      .onDelete('CASCADE');
    table
      .foreign('account_id', 'fk_mjt_entries_account')
      .references('accounts.id');
  });

  const templates: StoredTemplate[] = await knex('manual_journal_templates')
    .select('id', 'entries')
    .orderBy('id');

  for (const template of templates) {
    const entries = parseEntries(template.entries);
    if (entries.length === 0) continue;

    await knex('manual_journal_templates_entries').insert(
      entries.map((entry, index) => ({
        manual_journal_template_id: template.id,
        index: index + 1,
        account_id: entry.accountId,
        side: entry.side,
        amount: entry.amount ?? null,
        note: entry.note ?? null,
      })),
    );
  }

  await knex.schema.alterTable('manual_journal_templates', (table) => {
    table.dropColumn('entries');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('manual_journal_templates', (table) => {
    table.json('entries').nullable();
  });

  const templates = await knex('manual_journal_templates').select(
    'id',
    'enter_amount',
  );

  for (const template of templates) {
    const entries = await knex('manual_journal_templates_entries')
      .where('manual_journal_template_id', template.id)
      .orderBy('index');

    const data = entries.map((entry) => ({
      accountId: entry.accountId,
      side: entry.side,
      ...(entry.note !== null && { note: entry.note }),
      ...(template.enterAmount &&
        entry.amount !== null && { amount: Number(entry.amount) }),
    }));

    await knex('manual_journal_templates')
      .where('id', template.id)
      .update({ entries: JSON.stringify(data) });
  }

  await knex.schema.dropTableIfExists('manual_journal_templates_entries');
}

function parseEntries(
  entries: StoredTemplateEntry[] | string | null,
): StoredTemplateEntry[] {
  if (!entries) return [];
  const parsed = typeof entries === 'string' ? JSON.parse(entries) : entries;
  return Array.isArray(parsed) ? parsed : [];
}
