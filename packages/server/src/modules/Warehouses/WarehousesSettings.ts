import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { SettingsStore } from '../Settings/SettingsStore';
import { SETTINGS_PROVIDER } from '../Settings/Settings.types';
import { Features } from '@/common/types/Features';

@Injectable()
export class WarehousesSettings {
  constructor(
    @Inject(SETTINGS_PROVIDER)
    private readonly settingsStore: (
      trx?: Knex.Transaction,
    ) => Promise<SettingsStore>,
  ) {}

  /**
   * Marks multi-warehouses as activated.
   */
  public markMutliwarehoussAsActivated = async () => {
    const settings = await this.settingsStore();

    settings.set({ group: 'features', key: Features.WAREHOUSES, value: 1 });

    await settings.save();
  };

  /**
   * Checks whether multiple warehouses are active for the transaction.
   * @returns {boolean}
   */
  public isMultiWarehousesActive = async (trx?: Knex.Transaction) => {
    const settings = await this.settingsStore(trx);

    return settings.get({ group: 'features', key: Features.WAREHOUSES });
  };
}
