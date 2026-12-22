import { Global, Module } from '@nestjs/common';
import type { Knex } from 'knex';
import { SettingRepository } from './repositories/Setting.repository';
import { SettingsStore } from './SettingsStore';
import { SettingsApplicationService } from './SettingsApplication.service';
import { SaveSettingsService } from './commands/SaveSettings.service';
import { SettingsController } from './Settings.controller';
import { SETTINGS_PROVIDER } from './Settings.types';
import { GetSettingsService } from './queries/GetSettings.service';
import { SmsNotificationSettingsService } from './SmsNotificationSettings.service';
import { ClsModule } from 'nestjs-cls';
import { SMSModule } from '../SMS/SMS.module';
import { FeaturesModule } from '../Features/Features.module';

@Global()
@Module({
  imports: [
    ClsModule.forFeatureAsync({
      provide: SETTINGS_PROVIDER,
      inject: [SettingRepository],
      useFactory:
        (settingRepository: SettingRepository) =>
        async (trx?: Knex.Transaction) => {
          const settings = new SettingsStore(settingRepository);

          // Load settings from database.
          await settings.load(trx);

          return settings;
        },
      global: true,
      strict: true,
      type: 'function',
    }),
    SMSModule,
    FeaturesModule,
  ],
  providers: [
    SettingRepository,
    GetSettingsService,
    SettingsApplicationService,
    SaveSettingsService,
    SmsNotificationSettingsService,
  ],
  exports: [SettingRepository, SmsNotificationSettingsService],
  controllers: [SettingsController],
})
export class SettingsModule {}
