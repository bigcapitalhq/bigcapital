import type { Knex } from 'knex';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { TenantSeeder } from '@/libs/migration-seed/TenantSeeder';

const defaultBankAccounts = [
  { key: 'primary_bank_account_id', slug: 'bank-account' },
  { key: 'secondary_bank_account_id', slug: 'saving-bank-account' },
];

export default class SeedHomepageBankAccounts extends TenantSeeder {
  async up(knex: Knex) {
    const group = 'homepage';
    const accounts = await knex<{ id: number; slug: string }>('accounts')
      .select('id', 'slug')
      .where('account_type', ACCOUNT_TYPE.BANK)
      .where('active', true)
      .whereNotNull('seeded_at')
      .whereIn(
        'slug',
        defaultBankAccounts.map(({ slug }) => slug),
      )
      .orderBy('id');
    const existingKeys = await knex<{ group: string; key: string }>('settings')
      .where({ group })
      .whereIn(
        'key',
        defaultBankAccounts.map(({ key }) => key),
      )
      .pluck('key');

    const settings = defaultBankAccounts.flatMap(({ key, slug }) => {
      const account = accounts.find((entry) => entry.slug === slug);
      return account && !existingKeys.includes(key)
        ? [{ group, key, value: String(account.id) }]
        : [];
    });

    if (settings.length > 0) {
      await knex('settings').insert(settings);
    }
  }
}
