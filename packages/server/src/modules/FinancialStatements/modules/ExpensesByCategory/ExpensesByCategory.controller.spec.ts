import { Ability } from '@casl/ability';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { ReportsAction } from '../../types/Report.types';
import { ExpensesByCategoryController } from './ExpensesByCategory.controller';

describe('Expense Summary by Category authorization', () => {
  const guard = new PermissionGuard(new Reflector());
  const context = (action: ReportsAction) =>
    new ExecutionContextHost(
      [{ ability: new Ability([{ action, subject: AbilitySubject.Report }]) }],
      ExpensesByCategoryController,
      ExpensesByCategoryController.prototype.getExpensesByCategory,
    );

  it('requires its own report permission for all formats', () => {
    expect(() =>
      guard.canActivate(context(ReportsAction.READ_PURCHASES_BY_ITEMS)),
    ).toThrow(ForbiddenException);
    expect(
      guard.canActivate(context(ReportsAction.READ_EXPENSES_BY_CATEGORY)),
    ).toBe(true);
  });
});
