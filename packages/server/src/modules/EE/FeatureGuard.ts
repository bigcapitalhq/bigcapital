import { CanActivate, Inject, mixin, Type } from '@nestjs/common';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';

/**
 * Builds a controller guard for a feature managed by the organization.
 */
export function FeatureGuard(feature: Features): Type<CanActivate> {
  class RequiredFeatureGuard implements CanActivate {
    constructor(
      @Inject(FeaturesManager) private readonly features: FeaturesManager,
    ) {}

    /**
     * Allows requests only when the feature is accessible for this tenant.
     */
    async canActivate(): Promise<boolean> {
      return Boolean(await this.features.accessible(feature));
    }
  }

  return mixin(RequiredFeatureGuard);
}
