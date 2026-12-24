import { EventEmitter2 } from '@nestjs/event-emitter';
import { trackWorkflow } from '@/modules/EventsTracker/workflow-events';
import { CanActivate, Inject, mixin, Type } from '@nestjs/common';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';

/**
 * Track denied requests without counting feature discovery, permissions, or background license checks.
 */
export async function allowFeatureRequest(
  features: FeaturesManager,
  emitter: EventEmitter2,
  feature: Features,
): Promise<boolean> {
  const allowed = Boolean(await features.accessible(feature));
  if (!allowed)
    trackWorkflow(emitter, 'Feature restriction encountered', {
      properties: { feature, source: 'api' },
    });
  return allowed;
}

/** Builds a controller guard for a feature managed by the organization. */
export function FeatureGuard(feature: Features): Type<CanActivate> {
  class RequiredFeatureGuard implements CanActivate {
    /** Evaluate this one feature under the authenticated request context. */
    constructor(
      @Inject(EventEmitter2) private readonly emitter: EventEmitter2,
      @Inject(FeaturesManager) private readonly features: FeaturesManager,
    ) {}

    /** Allows requests only when the feature is accessible for this tenant. */
    async canActivate(): Promise<boolean> {
      return allowFeatureRequest(this.features, this.emitter, feature);
    }
  }

  return mixin(RequiredFeatureGuard);
}
