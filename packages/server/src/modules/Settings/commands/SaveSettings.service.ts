import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { pick } from 'lodash';
import { events } from '@/common/events/events';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { SettingsStore } from '../SettingsStore';
import { IOptionDTO, ISettingsDTO, SETTINGS_PROVIDER } from '../Settings.types';

@Injectable()
export class SaveSettingsService {
  constructor(
    @Inject(SETTINGS_PROVIDER)
    private readonly settingsStore: () => SettingsStore,
    private readonly eventEmitter: EventEmitter2,
    private readonly features: FeaturesManager,
  ) {}

  /**
   * Saves the given settings.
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
    settingsDTO.options.forEach((option: IOptionDTO) => {
      settingsStore.set({ ...option });
    });
    await settingsStore.save();
    if (
      settingsDTO.options.some(
        ({ group, key }) =>
          group === 'organization' && key === 'accounting_basis',
      )
    ) {
      await this.eventEmitter.emitAsync(events.settings.accountingBasisUpdated);
    }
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
