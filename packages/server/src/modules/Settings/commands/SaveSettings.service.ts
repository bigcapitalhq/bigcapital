import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { has, pick } from 'lodash';
import { events } from '@/common/events/events';
import { SettingsOptions } from '@/constants/metable-options';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { SettingsStore } from '../SettingsStore';
import {
  type IOptionDTO,
  type ISettingsDTO,
  type PreferenceChange,
  SETTINGS_PROVIDER,
} from '../Settings.types';

@Injectable()
export class SaveSettingsService {
  constructor(
    @Inject(SETTINGS_PROVIDER)
    private readonly settingsStore: () => SettingsStore,
    private readonly eventEmitter: EventEmitter2,
    private readonly features: FeaturesManager,
  ) {}

  /**
   * Saves the given settings and publishes only the changes that persisted.
   * @param {ISettingsDTO} settingsDTO
   */
  public async saveSettings(settingsDTO: ISettingsDTO) {
    const settingsStore = await this.settingsStore();
    const notDefinedOptions = this.validateNotDefinedSettings(
      settingsDTO.options,
      settingsStore,
    );
    const errorReasons: { type: string; code: number; keys: any[] }[] = [];
    if (notDefinedOptions.length) {
      errorReasons.push({
        type: 'OPTIONS.KEY.NOT.DEFINED',
        code: 200,
        keys: notDefinedOptions.map((o) => ({ ...pick(o, ['key', 'group']) })),
      });
    }
    if (errorReasons.length) {
      throw new Error(JSON.stringify(errorReasons));
    }
    const changes = this.getPreferenceChanges(
      settingsDTO.options,
      settingsStore,
    );
    for (const option of settingsDTO.options) {
      settingsStore.set({ ...option });
    }
    await settingsStore.save();
    if (
      settingsDTO.options.some(
        ({ group, key }) =>
          group === 'organization' && key === 'accounting_basis',
      )
    ) {
      await this.eventEmitter.emitAsync(events.settings.accountingBasisUpdated);
    }
    if (changes.length) {
      await this.eventEmitter.emitAsync(events.settings.preferencesChanged, {
        changes,
      });
    }
  }

  /** Compare each field's final value with the one the store would load before the edit. */
  private getPreferenceChanges(
    options: IOptionDTO[],
    store: SettingsStore,
  ): PreferenceChange[] {
    const finalOptions = new Map<string, IOptionDTO>();
    for (const option of options) {
      const { group, key } = option;
      // Only literal keys in the settings schema are safe to publish.
      if (
        typeof group === 'string' &&
        typeof key === 'string' &&
        has(SettingsOptions, [group, key])
      ) {
        finalOptions.set(`${group}.${key}`, option);
      }
    }
    const changes: PreferenceChange[] = [];
    for (const { group, key, value } of finalOptions.values()) {
      const type = store.config.getMetaType(key, group);
      const previous =
        store.get({ group, key }) ?? this.getPreferenceDefault(group, key);
      const before = SettingsStore.parseMetaValue(String(previous), type);
      const after = SettingsStore.parseMetaValue(String(value ?? ''), type);
      if (!Object.is(before, after)) {
        changes.push({
          group,
          key,
          ...(typeof after === 'boolean' && { enabled: after }),
        });
      }
    }
    return changes;
  }

  /** Match the defaults shown on a form before its first save. */
  private getPreferenceDefault(group: string, key: string): string | boolean {
    if (group === 'features') return this.features.getDefaultValue(key);
    if (group === 'organization' && key === 'accounting_basis') {
      return 'accrual';
    }
    if (key === 'account_code_unique') return true;
    if (key === 'table_size') return 'small';
    return '';
  }

  /**
   * Validates public settings and rejects locked feature changes before any write.
   */
  private validateNotDefinedSettings(
    options: IOptionDTO[],
    settingStore: SettingsStore,
  ) {
    const notDefined: IOptionDTO[] = [];
    for (const option of options) {
      if (option.group === 'enterprise') {
        throw new ForbiddenException(
          'Activate Enterprise through license validation.',
        );
      }
      if (option.group === 'features') {
        this.features.assertConfigurable(option.key);
      }
      const setting = settingStore.config.getMetaConfig(
        option.key,
        option.group,
      );
      if (!setting) {
        notDefined.push(option);
      }
    }
    return notDefined;
  }
}
