import {
  NavbarGroup,
  NavbarDivider,
  Button,
  Classes,
  Intent,
  MenuItem,
  Switch,
  Alignment,
} from '@blueprintjs/core';
import {
  ArrowsCwIcon,
  FileArrowInIcon,
  FileArrowOutIcon,
  GearIcon,
  PlusIcon,
  PrinterIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import { isEmpty } from 'lodash';
import React from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useBulkDeleteItemsDialog } from './hooks/use-bulk-delete-items-dialog';
import { useItemsListContext } from './ItemsListProvider';
import { withItems } from './withItems';
import { withItemsActions } from './withItemsActions';
import type { WithItemsProps } from './withItems';
import type { WithItemsActionsProps } from './withItemsActions';
import type { IFilterRole } from '@/components/AdvancedFilter/interfaces';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import {
  DashboardActionsBar,
  DashboardPreferencesButton,
  DashboardSearchButton,
  DashboardRowsHeightButton,
  FormattedMessage as T,
  Can,
  DashboardActionViewsList,
  AdvancedFilterPopover,
  DashboardFilterButton,
} from '@/components';
import {
  ItemAction,
  AbilitySubject,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { useSaveSettings } from '@/hooks/query';
import { useDownloadExportPdf } from '@/hooks/query/FinancialReports/use-export-pdf';
import { useRefreshItems } from '@/hooks/query/items';

interface ItemsActionsBarInnerProps
  extends Pick<WithItemsProps, 'itemsSelectedRows'>,
    WithItemsActionsProps,
    WithDialogActionsProps {
  searchKeyword?: string;
  itemsFilterRoles: IFilterRole[];
  itemsInactiveMode: boolean | undefined;
}

/**
 * Items actions bar.
 */
function ItemsActionsBarInner({
  searchKeyword = '',
  // #withItems
  itemsSelectedRows,
  itemsFilterRoles,

  // #withItemActions
  setItemsTableState,
  itemsInactiveMode,

  // #withDialogActions
  openDialog,
}: ItemsActionsBarInnerProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();

  const bulkDelete = useBulkDeleteItemsDialog();
  const { openBulkDeleteDialog } = bulkDelete;
  // `isValidatingBulkDeleteItems` is not on the return type (the hook returns
  // `isValidatingBulkDelete`); preserved latent bug — the value is `undefined`
  // at runtime, so the disable-while-validating never triggers.
  const isValidatingBulkDeleteItems = (
    bulkDelete as { isValidatingBulkDeleteItems?: boolean }
  ).isValidatingBulkDeleteItems;

  // Items list context.
  const { itemsSettings, itemsViews, fields, isItemsFetching } =
    useItemsListContext();
  const itemsTableSize = itemsSettings?.tableSize as string | undefined;

  // Exports pdf document.
  const { downloadAsync: downloadExportPdf } = useDownloadExportPdf();

  // Items refresh action.
  const { refresh } = useRefreshItems();

  // History context.
  const history = useHistory();

  // Handle `new item` button click.
  const onClickNewItem = () => {
    history.push('/items/new');
  };

  // Handle tab changing.
  const handleTabChange = (view?: { slug?: string }) => {
    setItemsTableState({ viewSlug: view ? view.slug : null });
  };

  // Handle cancel/confirm items bulk.
  const handleBulkDelete = () => {
    openBulkDeleteDialog(itemsSelectedRows);
  };

  // Handle inactive switch changing.
  const handleInactiveSwitchChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const checked = event.target.checked;
    setItemsTableState({ inactiveMode: checked });
  };
  // Handle refresh button click.
  const handleRefreshBtnClick = () => {
    refresh();
  };
  // Handle table row size change.
  const handleTableRowSizeChange = (size: string) => {
    saveSettings({
      options: [{ group: 'items', key: 'tableSize', value: size }],
    });
  };
  // Handles the import button click.
  const handleImportBtnClick = () => {
    history.push('/items/import');
  };

  // Handle the export button click.
  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'item' });
  };

  // Handle the print button click.
  const handlePrintBtnClick = () => {
    downloadExportPdf({ resource: 'Item' });
  };

  /**
   * Opens item preferences from the list toolbar.
   */
  const handlePreferencesClick = () => {
    history.push('/preferences/items');
  };

  if (!isEmpty(itemsSelectedRows)) {
    return (
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleBulkDelete}
            disabled={isValidatingBulkDeleteItems}
          />
        </NavbarGroup>
      </DashboardActionsBar>
    );
  }

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <DashboardActionViewsList
          resourceName={'items'}
          allMenuItem={true}
          allMenuItemText={<T id={'all_items'} />}
          views={itemsViews}
          onChange={handleTabChange}
        />
        <NavbarDivider />

        <Can I={ItemAction.Create} a={AbilitySubject.Item}>
          <Button
            className={Classes.MINIMAL}
            icon={<PlusIcon />}
            text={<T id={'new_item'} />}
            onClick={onClickNewItem}
          />
        </Can>
        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: itemsFilterRoles,
            defaultFieldKey: 'name',
            fields: fields,
            onFilterChange: (filterConditions: IFilterRole[]) => {
              setItemsTableState({ filterRoles: filterConditions });
            },
          }}
        >
          <DashboardFilterButton conditionsCount={itemsFilterRoles.length} />
        </AdvancedFilterPopover>
        <NavbarDivider />

        <Button
          className={Classes.MINIMAL}
          icon={<PrinterIcon />}
          text={<T id={'print'} />}
          onClick={handlePrintBtnClick}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowInIcon />}
          onClick={handleImportBtnClick}
          text={<T id={'import'} />}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowOutIcon />}
          text={<T id={'export'} />}
          onClick={handleExportBtnClick}
        />
        <NavbarDivider />
        <DashboardRowsHeightButton
          showMenuIcons
          initialValue={itemsTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />
        <Can I={ItemAction.Edit} a={AbilitySubject.Item}>
          <Switch
            labelElement={<T id={'inactive'} />}
            defaultChecked={itemsInactiveMode}
            onChange={handleInactiveSwitchChange}
          />
        </Can>
      </NavbarGroup>

      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) => setItemsTableState({ searchKeyword })}
          isLoading={isItemsFetching}
        />
        <Can I={PreferencesAbility.Mutate} a={AbilitySubject.Preferences}>
          <DashboardPreferencesButton aria-label={intl.get('preferences')}>
            <MenuItem
              icon={<GearIcon />}
              text={<T id="preferences" />}
              onClick={handlePreferencesClick}
            />
          </DashboardPreferencesButton>
        </Can>
        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<ArrowsCwIcon size={14} />}
          aria-label={intl.get('refresh')}
          onClick={handleRefreshBtnClick}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const ItemsActionsBar = FF.pipe(
  ItemsActionsBarInner,
  withDialogActions,
  withItemsActions,
  withItems(({ itemsSelectedRows, itemsTableState }) => ({
    itemsSelectedRows,
    itemsInactiveMode: itemsTableState.inactiveMode,
    searchKeyword: itemsTableState.searchKeyword,
    itemsFilterRoles: itemsTableState.filterRoles,
  })),
);
