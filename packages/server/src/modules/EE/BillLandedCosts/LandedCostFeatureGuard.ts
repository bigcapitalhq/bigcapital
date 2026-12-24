import { EventEmitter2 } from '@nestjs/event-emitter';
import { allowFeatureRequest } from '../FeatureGuard';
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '../../Features/FeaturesManager';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from './utils';

/**
 * Guard that rejects the landed cost endpoints once the landed cost feature
 * is not enabled.
 */
@Injectable()
export class LandedCostFeatureGuard implements CanActivate {
  /** Check access and record denials through the shared feature guard. */
  constructor(
    private readonly featuresManager: FeaturesManager,
    private readonly emitter: EventEmitter2,
  ) {}

  /**
   * Validates the landed cost feature is accessible.
   * @param {ExecutionContext} _context
   * @returns {Promise<boolean>}
   */
  async canActivate(_context: ExecutionContext): Promise<boolean> {
    const isAccessible = await allowFeatureRequest(
      this.featuresManager,
      this.emitter,
      Features.LANDED_COST,
    );
    if (!isAccessible) {
      throw new ServiceError(
        ERRORS.LANDED_COST_FEATURE_NOT_ENABLED,
        'The landed cost feature is not enabled.',
      );
    }
    return true;
  }
}
