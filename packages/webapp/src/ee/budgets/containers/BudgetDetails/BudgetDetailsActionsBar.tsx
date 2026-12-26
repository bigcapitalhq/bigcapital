import { Button, Classes, NavbarDivider, NavbarGroup } from '@blueprintjs/core';
import { ChartLineIcon, PencilIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { Can, DashboardActionsBar } from '@/components';
import {
  AbilitySubject,
  BudgetAction,
  ReportsAction,
} from '@/constants/abilityOption';
import { useAbilityContext } from '@/hooks';

interface BudgetDetailsActionsBarProps {
  budgetId?: number;
}

/**
 * Budget details actions bar.
 */
export function BudgetDetailsActionsBar({
  budgetId,
}: BudgetDetailsActionsBarProps) {
  const history = useHistory();
  const ability = useAbilityContext();

  const canEdit = ability.can(BudgetAction.Edit, AbilitySubject.Budget);
  const canRunReport = ability.can(
    ReportsAction.READ_BUDGET_VS_ACTUAL,
    AbilitySubject.Report,
  );

  // Handle the edit button click.
  const handleEditClick = () => {
    if (budgetId) {
      history.push(`/budgets/${budgetId}/edit`);
    }
  };

  // Handle the budget vs. actual report button click.
  const handleRunBudgetReportClick = () => {
    if (budgetId) {
      history.push(`/financial-reports/budget-vs-actual?budgetId=${budgetId}`);
    }
  };

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <Can I={BudgetAction.Edit} a={AbilitySubject.Budget}>
          <Button
            className={Classes.MINIMAL}
            icon={<PencilIcon />}
            text={intl.get('budget.edit')}
            onClick={handleEditClick}
          />
        </Can>
        {canEdit && canRunReport && <NavbarDivider />}
        <Can I={ReportsAction.READ_BUDGET_VS_ACTUAL} a={AbilitySubject.Report}>
          <Button
            className={Classes.MINIMAL}
            icon={<ChartLineIcon />}
            text={intl.get('budget_vs_actual_report')}
            onClick={handleRunBudgetReportClick}
          />
        </Can>
      </NavbarGroup>
    </DashboardActionsBar>
  );
}
