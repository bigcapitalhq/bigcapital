import { Injectable } from '@nestjs/common';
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
  public async accessible(feature: string) {
    return this.drive.accessible(feature);
  }

  /**
   * Retrieves the all features and their accessible value and default value.
   * @returns {Promise<IFeatureAllItem[]>}
   */
  public async all(): Promise<IFeatureAllItem[]> {
    return (await this.getSnapshot()).features;
  }

  /** Retrieves effective feature flags and license status for the dashboard. */
  public getSnapshot() {
    return this.drive.getSnapshot();
  }

  /** Reads a feature's default without loading the workspace settings again. */
  public getDefaultValue(feature: string): boolean {
    return this.drive.getDefaultValue(feature);
  }

  /** Verifies that a feature switch can be changed through preferences. */
  public assertConfigurable(feature: string): void {
    this.drive.assertConfigurable(feature);
  }
}
