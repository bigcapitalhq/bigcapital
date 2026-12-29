import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { FeaturesSettingsDriver } from './FeaturesSettingsDriver';
import { IFeatureAllItem } from '@/common/types/Features';

@Injectable()
export class FeaturesManager {
  constructor(private drive: FeaturesSettingsDriver) {}

  /**
   * Turns-on the given feature name.
   * @param {string} feature
   * @returns {Promise<void>}
   */
  public turnOn(feature: string) {
    return this.drive.turnOn(feature);
  }

  /**
   * Turns-off the given feature name.
   * @param {string} feature
   * @returns {Promise<void>}
   */
  public turnOff(feature: string) {
    return this.drive.turnOff(feature);
  }

  /**
   * Determines whether the given feature is accessible.
   * @param {string} feature
   * @returns {Promise<boolean>}
   */
  public async accessible(feature: string, trx?: Knex.Transaction) {
    return this.drive.accessible(feature, trx);
  }

  /**
   * Retrieves the all features and their accessible value and default value.
   * @returns {Promise<IFeatureAllItem[]>}
   */
  public async all(): Promise<IFeatureAllItem[]> {
    return (await this.getSnapshot()).features;
  }

  /**
   * Retrieves effective feature flags and license status for the dashboard.
   */
  public getSnapshot() {
    return this.drive.getSnapshot();
  }

  /**
   * Verifies that a feature switch can be changed through preferences.
   */
  public assertConfigurable(feature: string): void {
    this.drive.assertConfigurable(feature);
  }
}
