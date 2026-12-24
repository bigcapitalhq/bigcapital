import { Module } from '@nestjs/common';
import { EnterpriseLicenseModule } from '../EnterpriseLicense/EnterpriseLicense.module';
import { FeaturesConfigureManager } from './FeaturesConfigureManager';
import { FeaturesManager } from './FeaturesManager';
import { FeaturesSettingsDriver } from './FeaturesSettingsDriver';
import { FeaturesConfigure } from './FeaturesConfigure';

@Module({
  imports: [EnterpriseLicenseModule],
  providers: [
    FeaturesManager,
    FeaturesSettingsDriver,
    FeaturesConfigureManager,
    FeaturesConfigure,
  ],
  exports: [FeaturesManager],
})
export class FeaturesModule {}
