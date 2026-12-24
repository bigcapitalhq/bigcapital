import { EventEmitter2 } from '@nestjs/event-emitter';
import { Features } from '@/common/types/Features';
import { ServiceError } from '@/modules/Items/ServiceError';
import { BudgetsFeatureGuard } from './BudgetsFeatureGuard';
import { ERRORS } from './types/Budgets.types';

describe('BudgetsFeatureGuard', () => {
  const buildGuard = (accessible: boolean) => {
    const featuresManager = {
      accessible: jest.fn().mockResolvedValue(accessible),
    };
    const guard = new BudgetsFeatureGuard(
      featuresManager as any,
      new EventEmitter2(),
    );
    return { guard, featuresManager };
  };

  it('allows the request when the budgeting feature is enabled', async () => {
    const { guard, featuresManager } = buildGuard(true);

    await expect(guard.canActivate({} as any)).resolves.toBe(true);
    expect(featuresManager.accessible).toHaveBeenCalledWith(Features.BUDGETING);
  });

  it('rejects the request once the feature is disabled', async () => {
    const { guard } = buildGuard(false);

    try {
      await guard.canActivate({} as any);
      throw new Error('Expected the guard to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceError);
      expect((error as ServiceError).errorType).toBe(
        ERRORS.BUDGETING_FEATURE_NOT_ENABLED,
      );
    }
  });
});
