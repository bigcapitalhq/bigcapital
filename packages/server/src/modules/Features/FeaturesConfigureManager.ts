import { Injectable } from '@nestjs/common';
import type { IFeatureConfiugration } from '@/common/types/Features';
import { FeaturesConfigure } from './FeaturesConfigure';

@Injectable()
export class FeaturesConfigureManager {
  constructor(private readonly featuresConfigure: FeaturesConfigure) {}

  /**
   * Retrieves the feature configuration, including any license requirement.
   * @param {string} featureName
   * @returns {IFeatureConfiugration | undefined}
   */
  getFeatureConfigure(featureName: string): IFeatureConfiugration | undefined {
    return this.featuresConfigure.getConfigure().find(
      /**
       * Match the stable feature identifier used by settings and guards.
       */
      (feature) => feature.name === featureName,
    );
  }
}
