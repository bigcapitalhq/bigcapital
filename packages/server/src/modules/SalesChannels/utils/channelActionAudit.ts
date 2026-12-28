import type { ClsService } from 'nestjs-cls';
import { fn } from 'objection';

/**
 * Records the operator and database time for a posting or exclusion decision.
 */
export function actionAudit(cls: ClsService) {
  return {
    actionBy: cls.get<number>('userId'),
    actionAt: fn.now(0),
  };
}
