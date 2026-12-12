import type { Knex } from 'knex';

// Raw SQL skips knex's identifier mapping; tenant tables and columns are
// stored upper-case.
const TABLE = 'UNCATEGORIZED_CASHFLOW_TRANSACTIONS';
const INDEX = 'UNCAT_CASHFLOW_TRX_PLAID_TRX_ID_UNIQUE';

const hasIndex = async (knex: Knex): Promise<boolean> => {
  const [rows] = await knex.raw(`SHOW INDEX FROM ${TABLE} WHERE Key_name = ?`, [
    INDEX,
  ]);
  return rows.length > 0;
};

const getCharset = async (knex: Knex): Promise<string> => {
  const [[{ charset }]] = await knex.raw(
    `SELECT CHARACTER_SET_NAME AS charset FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
        AND COLUMN_NAME = 'PLAID_TRANSACTION_ID'`,
    [TABLE],
  );
  return charset;
};

/**
 * One bank line per Plaid transaction. Plaid transaction ids are
 * case-sensitive, but the column used a case-insensitive collation and had no
 * unique index, so CreateUncategorizedTransactionService's duplicate-key
 * handling never ran. Make the column compare exactly and add the index.
 *
 * Changes nothing and stops if duplicate lines are already stored, listing
 * them so they can be removed first.
 */
export async function up(knex: Knex): Promise<void> {
  if (await hasIndex(knex)) return;

  const [duplicates] = await knex.raw(
    `SELECT BINARY PLAID_TRANSACTION_ID AS plaid_id, GROUP_CONCAT(ID) AS ids
       FROM ${TABLE}
      WHERE PLAID_TRANSACTION_ID IS NOT NULL
      GROUP BY BINARY PLAID_TRANSACTION_ID
     HAVING COUNT(*) > 1`,
  );
  if (duplicates.length > 0) {
    const list = duplicates.map((d) => `[${d.ids}]`).join(', ');
    throw new Error(
      `${TABLE} has bank lines with the same Plaid transaction id (ids ${list}); remove the extra lines first.`,
    );
  }
  const charset = await getCharset(knex);
  await knex.raw(
    `ALTER TABLE ${TABLE} MODIFY PLAID_TRANSACTION_ID VARCHAR(255) CHARACTER SET ${charset} COLLATE ${charset}_bin NULL`,
  );
  await knex.raw(
    `ALTER TABLE ${TABLE} ADD UNIQUE INDEX ${INDEX} (PLAID_TRANSACTION_ID)`,
  );
}

export async function down(knex: Knex): Promise<void> {
  if (!(await hasIndex(knex))) return;
  await knex.raw(`ALTER TABLE ${TABLE} DROP INDEX ${INDEX}`);
  const charset = await getCharset(knex);
  await knex.raw(
    `ALTER TABLE ${TABLE} MODIFY PLAID_TRANSACTION_ID VARCHAR(255) CHARACTER SET ${charset} COLLATE ${charset}_general_ci NULL`,
  );
}
