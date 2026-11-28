import { Alert, Button, Classes, Intent } from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import {
  AppToaster,
  Can,
  DashboardActionsBar,
  FormattedMessage as T,
  Icon,
} from '@/components';
import { AbilitySubject, BudgetAction } from '@/constants/abilityOption';
import { useBulkDeleteBudgets } from '@/hooks/query/budgets';

interface BudgetsActionsBarProps {
  selectedIds: number[];
  onClearSelection: () => void;
}

/**
 * Budgets actions bar.
 */
export function BudgetsActionsBar({
  selectedIds,
  onClearSelection,
}: BudgetsActionsBarProps) {
  const history = useHistory();
  const [budgetIdsToDelete, setBudgetIdsToDelete] = useState<number[]>([]);
  const { mutate: bulkDeleteBudgets, isPending } = useBulkDeleteBudgets();

  // Handle the new budget button click.
  const handleNewBudgetClick = () => {
    history.push('/budgets/new');
  };

  const closeBulkDeleteAlert = () => setBudgetIdsToDelete([]);

  const handleConfirmBulkDelete = () => {
    bulkDeleteBudgets(
      { ids: budgetIdsToDelete },
      {
        onSuccess: () => {
          closeBulkDeleteAlert();
          onClearSelection();
          AppToaster.show({
            message: intl.get('budget.bulk_deleted_success'),
            intent: Intent.SUCCESS,
          });
        },
        onError: () => {
          AppToaster.show({
            message: intl.get('budget.bulk_deleted_error'),
            intent: Intent.DANGER,
          });
        },
      },
    );
  };

  return (
    <DashboardActionsBar>
      <Can I={BudgetAction.Create} a={AbilitySubject.Budget}>
        <Button
          className={Classes.MINIMAL}
          icon={<Icon icon={'plus'} />}
          text={<T id={'budget.form.new_title'} />}
          onClick={handleNewBudgetClick}
        />
      </Can>
      <Can I={BudgetAction.Delete} a={AbilitySubject.Budget}>
        {selectedIds.length > 0 && (
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon="trash-16" iconSize={16} />}
            text={<T id="delete" />}
            intent={Intent.DANGER}
            onClick={() => setBudgetIdsToDelete(selectedIds)}
          />
        )}
        <Alert
          cancelButtonText={intl.get('cancel')}
          confirmButtonText={intl.get('delete')}
          icon="trash"
          intent={Intent.DANGER}
          isOpen={budgetIdsToDelete.length > 0}
          loading={isPending}
          onCancel={closeBulkDeleteAlert}
          onConfirm={handleConfirmBulkDelete}
        >
          <p>
            <T
              id="budget.bulk_delete_confirm"
              values={{ count: budgetIdsToDelete.length }}
            />
          </p>
        </Alert>
      </Can>
    </DashboardActionsBar>
  );
}
