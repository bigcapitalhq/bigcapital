import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { SettingsStore } from '../Settings/SettingsStore';
import { Setting } from '../Settings/models/Setting';
import { SETTINGS_PROVIDER } from '../Settings/Settings.types';
import { transactionIncrement } from '@/utils/transaction-increment';

/**
 * Auto increment orders service.
 */
@Injectable()
export class AutoIncrementOrdersService {
  constructor(
    @Inject(SETTINGS_PROVIDER)
    private readonly settingsStore: (
      trx?: Knex.Transaction,
    ) => Promise<SettingsStore>,
  ) {}

  /**
   * Check if the auto increment is enabled for the given settings group.
   * @param {string} settingsGroup - Settings group.
   * @returns {Promise<boolean>}
   */
  public autoIncrementEnabled = async (
    settingsGroup: string,
    trx?: Knex.Transaction,
  ): Promise<boolean> => {
    const settingsStore = await this.settingsStore(trx);
    const group = settingsGroup;

    // Settings service transaction number and prefix.
    return settingsStore.get({ group, key: 'auto_increment' }, false);
  };

  /** Locks an enabled counter until the created-event listener advances it or the write rolls back. */
  public async resolveTransactionNumber(
    group: string,
    requestedNumber: string | undefined,
    trx: Knex.Transaction,
  ): Promise<string> {
    if (!(await this.autoIncrementEnabled(group, trx))) {
      return requestedNumber || '';
    }

    // Explicit numbers also advance the counter. Lock it before taking foreign key locks.
    await Setting.query(trx)
      .findOne({ group, key: 'next_number' })
      .select('id')
      .forUpdate();

    return requestedNumber || this.getNextTransactionNumber(group, trx);
  }

  /**
   * Retrieve the next service transaction number.
   * @param {string} settingsGroup
   * @param {Function} getMaxTransactionNo
   * @return {Promise<string>}
   */
  async getNextTransactionNumber(
    group: string,
    trx?: Knex.Transaction,
  ): Promise<string> {
    const settingsStore = await this.settingsStore(trx);

    // Settings service transaction number and prefix.
    const autoIncrement = settingsStore.get(
      { group, key: 'auto_increment' },
      false,
    );

    const settingNo = settingsStore.get({ group, key: 'next_number' }, '');
    const settingPrefix = settingsStore.get(
      { group, key: 'number_prefix' },
      '',
    );
    return autoIncrement ? `${settingPrefix}${settingNo}` : '';
  }

  /**
   * Increment setting next number.
   * @param {string} orderGroup - Order group.
   * @param {string} orderNumber -Order number.
   */
  async incrementSettingsNextNumber(group: string, trx?: Knex.Transaction) {
    const settingsStore = await this.settingsStore(trx);

    const settingNo = settingsStore.get({ group, key: 'next_number' });
    const autoIncrement = settingsStore.get({ group, key: 'auto_increment' });

    // // Can't continue if the auto-increment of the service was disabled.
    if (!autoIncrement) {
      return;
    }
    settingsStore.set(
      { group, key: 'next_number' },
      transactionIncrement(settingNo),
    );
    await settingsStore.save(trx);
  }
}
