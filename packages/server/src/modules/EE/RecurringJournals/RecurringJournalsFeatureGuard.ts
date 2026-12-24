import { EventEmitter2 } from '@nestjs/event-emitter';
import { allowFeatureRequest } from '../FeatureGuard';
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from './RecurringJournal.types';

/**
 * Guard that rejects the recurring journals endpoints once the recurring
 * journals feature is not enabled.
 */
@Injectable()
export class RecurringJournalsFeatureGuard implements CanActivate {
  /** Check access and record denials through the shared feature guard. */
  constructor(
    private readonly featuresManager: FeaturesManager,
    private readonly emitter: EventEmitter2,
  ) {}

  async canActivate(_context: ExecutionContext): Promise<boolean> {
    const isAccessible = await allowFeatureRequest(
      this.featuresManager,
      this.emitter,
      Features.RECURRING_JOURNALS,
    );
    if (!isAccessible) {
      throw new ServiceError(
        ERRORS.RECURRING_JOURNAL_FEATURE_NOT_ENABLED,
        'The recurring journals feature is not enabled.',
      );
    }
    return true;
  }
}
