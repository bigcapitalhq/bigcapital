import { Ability } from '@casl/ability';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BudgetVsActualController } from '@/modules/FinancialStatements/modules/BudgetVsActual/BudgetVsActual.controller';
import { ReportsAction } from '@/modules/FinancialStatements/types/Report.types';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { BudgetsController } from './Budgets.controller';
import type { BudgetsApplication } from './BudgetsApplication.service';
import { BudgetAction } from './types/Budgets.types';

const budgetRule = (action: BudgetAction) => ({
  action,
  subject: AbilitySubject.Budget,
});
const reportRule = {
  action: ReportsAction.READ_BUDGET_VS_ACTUAL,
  subject: AbilitySubject.Report,
};

describe('Budget authorization', () => {
  const guard = new PermissionGuard(new Reflector());
  const checkPermission = (
    controller: typeof BudgetsController | typeof BudgetVsActualController,
    handler: ReturnType<ExecutionContext['getHandler']>,
    ability: Ability,
  ) =>
    guard.canActivate({
      switchToHttp: () => ({ getRequest: () => ({ ability }) }),
      getHandler: () => handler,
      getClass: () => controller,
    } as ExecutionContext);

  it.each([
    ['getBudgets', BudgetAction.View],
    ['getBudget', BudgetAction.View],
    ['createBudget', BudgetAction.Create],
    ['editBudget', BudgetAction.Edit],
    ['deleteBudget', BudgetAction.Delete],
    ['bulkDeleteBudgets', BudgetAction.Delete],
  ] as const)('%s requires Budget %s access', (method, action) => {
    const handler = BudgetsController.prototype[method];
    const allowed = new Ability([budgetRule(action)]);
    const denied = new Ability(
      Object.values(BudgetAction)
        .filter((otherAction) => otherAction !== action)
        .map(budgetRule),
    );

    expect(checkPermission(BudgetsController, handler, allowed)).toBe(true);
    expect(() => checkPermission(BudgetsController, handler, denied)).toThrow(
      ForbiddenException,
    );
  });

  it.each([
    [BudgetsController, BudgetsController.prototype.getBudgetPrefill],
    [
      BudgetVsActualController,
      BudgetVsActualController.prototype.budgetVsActual,
    ],
  ] as const)(
    'requires Budget View and report access on %p',
    (controller, handler) => {
      const view = budgetRule(BudgetAction.View);
      const report = new Ability([reportRule]);
      const budget = new Ability([view]);
      const both = new Ability([view, reportRule]);

      expect(() => checkPermission(controller, handler, report)).toThrow(
        ForbiddenException,
      );
      expect(() => checkPermission(controller, handler, budget)).toThrow(
        ForbiddenException,
      );
      expect(checkPermission(controller, handler, both)).toBe(true);
    },
  );

  it('requires Create for new budget accounts and View for saved budget accounts', () => {
    const getBudgetAccounts = jest.fn();
    const application: Pick<BudgetsApplication, 'getBudgetAccounts'> = {
      getBudgetAccounts,
    };
    const controller = new BudgetsController(application as BudgetsApplication);
    const creator = { ability: new Ability([budgetRule(BudgetAction.Create)]) };
    const viewer = { ability: new Ability([budgetRule(BudgetAction.View)]) };
    const editor = {
      ability: new Ability([
        budgetRule(BudgetAction.View),
        budgetRule(BudgetAction.Edit),
      ]),
    };

    expect(() => controller.getBudgetAccounts({}, viewer)).toThrow(
      ForbiddenException,
    );
    expect(() =>
      controller.getBudgetAccounts({ budgetId: 1 }, creator),
    ).toThrow(ForbiddenException);
    expect(getBudgetAccounts).not.toHaveBeenCalled();

    controller.getBudgetAccounts({}, creator);
    controller.getBudgetAccounts({ budgetId: 1 }, viewer);
    controller.getBudgetAccounts({ budgetId: 1 }, editor);
    expect(getBudgetAccounts.mock.calls).toEqual([
      [undefined, { includeActiveAccounts: true }],
      [1, { includeActiveAccounts: false }],
      [1, { includeActiveAccounts: true }],
    ]);
  });
});
