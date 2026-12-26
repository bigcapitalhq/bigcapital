import {
  Alert,
  Alignment,
  Button,
  Classes,
  Intent,
  NavbarDivider,
  NavbarGroup,
} from '@blueprintjs/core';
import { PlusIcon, TrashIcon } from '@blueprintjs/icons/next';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useBudgetsListContext } from './BudgetsListProvider';
import {
  AppToaster,
  Can,
  DashboardActionsBar,
  DashboardSearchButton,
  DashboardRowsHeightButton,
  FormattedMessage as T,
} from '@/components';
import {
  AbilitySubject,
  BudgetAction,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { TABLES } from '@/constants/tables';
import { useBulkDeleteBudgets } from '@/ee/budgets/hooks/query';
import { useSaveSettings } from '@/hooks/query/settings';

interface BudgetsActionsBarProps {
  searchKeyword: string;
  onSearchChange: (searchKeyword: string) => void;
  selectedIds: number[];
  onClearSelection: () => void;
}

/**
 * Budgets actions bar.
 */
export function BudgetsActionsBar({
  searchKeyword,
  onSearchChange,
  selectedIds,
  onClearSelection,
}: BudgetsActionsBarProps) {
  const history = useHistory();
  const [budgetIdsToDelete, setBudgetIdsToDelete] = useState<number[]>([]);
  const { mutate: bulkDeleteBudgets, isPending } = useBulkDeleteBudgets();
  const { budgetsTableSize, isBudgetsFetching } = useBudgetsListContext();
  const { mutate: saveSettings } = useSaveSettings();

  // Handle the new budget button click.
  const handleNewBudgetClick = () => {
    history.push('/budgets/new');
  };

  const handleTableRowSizeChange = (size: string) => {
    saveSettings({
      options: [{ group: TABLES.BUDGETS, key: 'tableSize', value: size }],
    });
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
      <NavbarGroup>
        {selectedIds.length > 0 ? (
          <Can I={BudgetAction.Delete} a={AbilitySubject.Budget}>
            <Button
              className={Classes.MINIMAL}
              icon={<TrashIcon />}
              text={<T id="delete" />}
              intent={Intent.DANGER}
              onClick={() => setBudgetIdsToDelete(selectedIds)}
            />
            <Alert
              cancelButtonText={intl.get('cancel')}
              confirmButtonText={intl.get('delete')}
              icon={<TrashIcon />}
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
        ) : (
          <>
            <Can I={BudgetAction.Create} a={AbilitySubject.Budget}>
              <Button
                className={Classes.MINIMAL}
                icon={<PlusIcon />}
                text={<T id={'budget.form.new_title'} />}
                onClick={handleNewBudgetClick}
              />
            </Can>
            <Can I={PreferencesAbility.Mutate} a={AbilitySubject.Preferences}>
              <NavbarDivider />
              <DashboardRowsHeightButton
                value={budgetsTableSize}
                onChange={handleTableRowSizeChange}
              />
              <NavbarDivider />
            </Can>
          </>
        )}
      </NavbarGroup>
      {selectedIds.length === 0 && (
        <NavbarGroup align={Alignment.RIGHT}>
          <DashboardSearchButton
            value={searchKeyword}
            onChange={onSearchChange}
            isLoading={isBudgetsFetching}
          />
        </NavbarGroup>
      )}
    </DashboardActionsBar>
  );
}
