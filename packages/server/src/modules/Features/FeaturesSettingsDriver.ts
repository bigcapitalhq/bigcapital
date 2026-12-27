import { FeaturesConfigureManager } from './FeaturesConfigureManager';
import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { SETTINGS_PROVIDER } from '../Settings/Settings.types';
import { SettingsStore } from '../Settings/SettingsStore';
import {
  IFeatureAllItem,
  IFeatureConfiugration,
} from '@/common/types/Features';
import { FeaturesConfigure } from './FeaturesConfigure';
import { EnterpriseLicenseService } from '../EnterpriseLicense/EnterpriseLicense.service';

@Injectable()
export class FeaturesSettingsDriver {
  constructor(
    private readonly configure: FeaturesConfigureManager,
    private readonly featuresConfigure: FeaturesConfigure,
    private readonly license: EnterpriseLicenseService,

    @Inject(SETTINGS_PROVIDER)
    private readonly settings: () => Promise<SettingsStore>,
  ) {}

  /**
   * Enables a configurable feature for the current organization.
   * @param {string} feature - The feature name.
   * @returns {Promise<void>}
   */
  async turnOn(feature: string) {
    await this.setEnabled(feature, true);
  }

  /**
   * Disables a configurable feature for the current organization.
   * @param {string} feature - The feature name.
   * @returns {Promise<void>}
   */
  async turnOff(feature: string) {
    await this.setEnabled(feature, false);
  }

  /** Saves an organization's feature choice only when the server license allows it. */
  private async setEnabled(feature: string, enabled: boolean) {
    this.assertConfigurable(feature);
    const settingsStore = await this.settings();
    settingsStore.set({ group: 'features', key: feature, value: enabled });
    await settingsStore.save();
  }

  /**
   * Determines whether the feature is available and enabled.
   * @param {string} feature - The feature name.
   * @returns {Promise<boolean>}
   */
  async accessible(feature: string) {
    const config = this.configure.getFeatureConfigure(feature);
    if (!config || this.isLocked(config)) return false;

    return this.resolve(config, await this.settings()).isAccessible;
  }

  /** Returns the configured switch value before a workspace saves its first choice. */
  getDefaultValue(feature: string): boolean {
    return this.configure.getFeatureConfigure(feature)?.defaultValue ?? false;
  }

  /** Rejects attempts to change a feature that the organization cannot configure. */
  assertConfigurable(feature: string): void {
    const config = this.configure.getFeatureConfigure(feature);
    if (config && this.isLocked(config)) {
      throw new ForbiddenException(
        'An Enterprise license is required for this feature.',
      );
    }
  }

  /** Applies license requirements independently of the saved feature switch. */
  private isLocked(config: IFeatureConfiugration): boolean {
    return config.enterprise === true && !this.license.hasAccess();
  }

  /** Resolves a feature using the same rules for guards and dashboard metadata. */
  private resolve(
    config: IFeatureConfiugration,
    store: SettingsStore,
  ): IFeatureAllItem {
    const { name, defaultValue = false } = config;
    const isLocked = this.isLocked(config);
    return {
      name,
      isLocked,
      isAccessible:
        !isLocked && store.get({ group: 'features', key: name }, defaultValue),
      defaultAccessible: !isLocked && defaultValue,
    };
  }

  /**
   * Combines saved feature choices with the in-memory license status.
   */
  async getSnapshot() {
    const store = await this.settings();
    const features: IFeatureAllItem[] = [];
    for (const config of this.featuresConfigure.getConfigure()) {
      features.push(this.resolve(config, store));
    }
    return { features, enterpriseLicenseActive: this.license.isActive() };
  }
}
