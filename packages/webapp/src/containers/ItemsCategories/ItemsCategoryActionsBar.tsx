import {
  NavbarGroup,
  NavbarDivider,
  Button,
  Classes,
  Intent,
  Alignment,
} from '@blueprintjs/core';
import {
  FileArrowInIcon,
  FileArrowOutIcon,
  PlusIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import { useHistory } from 'react-router-dom';
import { useBulkDeleteItemCategoriesDialog } from './hooks/use-bulk-delete-item-categories-dialog';
import { useItemsCategoriesContext } from './ItemsCategoriesProvider';
import { withItemCategories } from './withItemCategories';
import { withItemCategoriesActions } from './withItemCategoriesActions';
import type { WithItemCategoriesActionsProps } from './withItemCategoriesActions';
import type { IFilterRole } from '@/components/AdvancedFilter/interfaces';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import {
  FormattedMessage as T,
  AdvancedFilterPopover,
  DashboardFilterButton,
  DashboardActionsBar,
  DashboardSearchButton,
  DashboardRowsHeightButton,
} from '@/components';
import { DialogsName } from '@/constants/dialogs';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { useSaveSettings } from '@/hooks/query';

interface ItemsCategoryActionsBarInnerProps
  extends WithItemCategoriesActionsProps,
    WithDialogActionsProps,
    WithAlertActionsProps {
  searchKeyword?: string;
  itemsCategoriesSelectedRows: number[];
  categoriesFilterConditions: IFilterRole[];
}

/**
 * Items categories actions bar.
 */
function ItemsCategoryActionsBarInner({
  searchKeyword = '',
  // #withItemCategories
  itemsCategoriesSelectedRows,

  categoriesFilterConditions,

  //
  setItemsCategoriesTableState,

  // #withDialog
  openDialog,

  // #withAlertActions
  openAlert,
}: ItemsCategoryActionsBarInnerProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();
  const { fields, itemsCategoriesSettings, isCategoriesFetching } =
    useItemsCategoriesContext();
  const itemsCategoriesTableSize = itemsCategoriesSettings?.tableSize as
    | string
    | undefined;
  const history = useHistory();

  const bulkDelete = useBulkDeleteItemCategoriesDialog();
  const { openBulkDeleteDialog } = bulkDelete;

  const onClickNewCategory = () => {
    openDialog('item-category-form', {});
  };

  const handleImportBtnClick = () => {
    history.push('/item/categories/import');
  };

  // Handle the items categories bulk delete.
  const handleBulkDelete = () => {
    openBulkDeleteDialog(itemsCategoriesSelectedRows);
  };
  // Handle the export button click.
  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'item_category' });
  };
  // Handle table row size change.
  const handleTableRowSizeChange = (size: string) => {
    saveSettings({
      options: [{ group: 'item_categories', key: 'table_size', value: size }],
    });
  };

  if (itemsCategoriesSelectedRows?.length) {
    return (
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleBulkDelete}
          />
        </NavbarGroup>
      </DashboardActionsBar>
    );
  }

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <Button
          className={Classes.MINIMAL}
          icon={<PlusIcon />}
          text={<T id={'new_category'} />}
          onClick={onClickNewCategory}
        />
        <NavbarDivider />

        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: categoriesFilterConditions,
            defaultFieldKey: 'name',
            fields: fields,
            onFilterChange: (filterConditions: IFilterRole[]) => {
              setItemsCategoriesTableState({ filterRoles: filterConditions });
            },
          }}
        >
          <DashboardFilterButton
            conditionsCount={categoriesFilterConditions.length}
          />
        </AdvancedFilterPopover>

        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowInIcon />}
          text={<T id={'import'} />}
          onClick={handleImportBtnClick}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowOutIcon />}
          text={<T id={'export'} />}
          onClick={handleExportBtnClick}
        />
        <NavbarDivider />
        <DashboardRowsHeightButton
          initialValue={itemsCategoriesTableSize}
          onChange={handleTableRowSizeChange}
        />
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) =>
            setItemsCategoriesTableState({ searchKeyword })
          }
          isLoading={isCategoriesFetching}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const ItemsCategoryActionsBar = FF.pipe(
  ItemsCategoryActionsBarInner,
  withItemCategoriesActions,
  withAlertActions,
  withItemCategories(
    ({ itemsCategoriesTableState, itemsCategoriesSelectedRows }) => ({
      itemsCategoriesSelectedRows,
      searchKeyword: itemsCategoriesTableState.searchKeyword,
      categoriesFilterConditions: itemsCategoriesTableState.filterRoles,
    }),
  ),
  withDialogActions,
);
