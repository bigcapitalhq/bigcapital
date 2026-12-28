import {
  Button,
  Classes,
  NavbarDivider,
  NavbarGroup,
  Intent,
  MenuDivider,
  MenuItem,
  Alignment,
} from '@blueprintjs/core';
import {
  ArrowsCwIcon,
  FileArrowInIcon,
  FileArrowOutIcon,
  GearIcon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import { isEmpty } from 'lodash';
import React from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useBulkDeleteReceiptsDialog } from './hooks/use-bulk-delete-receipts-dialog';
import { useReceiptsListContext } from './ReceiptsListProvider';
import { withReceipts } from './withReceipts';
import { withReceiptsActions } from './withReceiptsActions';
import type { WithReceiptsProps } from './withReceipts';
import type { WithReceiptsActionsProps } from './withReceiptsActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import {
  AdvancedFilterPopover,
  DashboardFilterButton,
  FormattedMessage as T,
  DashboardRowsHeightButton,
} from '@/components';
import {
  Can,
  If,
  DashboardActionsBar,
  DashboardSearchButton,
  DashboardPreferencesButton,
  DashboardActionViewsList,
} from '@/components';
import {
  SaleReceiptAction,
  AbilitySubject,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useSaveSettings } from '@/hooks/query';
import { useDownloadExportPdf } from '@/hooks/query/FinancialReports/use-export-pdf';
import { useRefreshReceipts } from '@/hooks/query/receipts';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

interface ReceiptActionsBarProps
  extends Pick<WithReceiptsProps, 'receiptSelectedRows'>,
    WithReceiptsActionsProps,
    WithDialogActionsProps,
    WithDrawerActionsProps {
  searchKeyword?: string;
  receiptsFilterConditions: any[];
}

/**
 * Receipts actions bar.
 */
function ReceiptActionsBarInner({
  searchKeyword = '',
  // #withReceiptsActions
  setReceiptsTableState,

  // #withReceipts
  receiptsFilterConditions,
  receiptSelectedRows = [],

  // #withDialogActions
  openDialog,

  // #withDrawerActions
  openDrawer,
}: ReceiptActionsBarProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();

  const history = useHistory();
  const canManagePreferences = useAbilityContext().can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );

  // Sale receipts list context.
  const { receiptsViews, fields, receiptSettings, isReceiptsFetching } =
    useReceiptsListContext();
  const receiptsTableSize = receiptSettings?.tableSize as string | undefined;

  // Exports pdf document.
  const { downloadAsync: downloadExportPdf } = useDownloadExportPdf();

  // Handle new receipt button click.
  const onClickNewReceipt = () => {
    history.push('/receipts/new');
  };

  // Sale receipt refresh action.
  const { refresh } = useRefreshReceipts();

  const handleTabChange = (view: { slug?: string } | null) => {
    setReceiptsTableState({
      viewSlug: view ? view.slug : null,
    });
  };

  // Handle click a refresh sale estimates
  const handleRefreshBtnClick = () => {
    refresh();
  };

  // Handle table row size change.
  const handleTableRowSizeChange = (size: any) => {
    saveSettings({
      options: [{ group: 'salesReceipts', key: 'tableSize', value: size }],
    });
  };

  // Handle the import button click.
  const handleImportBtnClick = () => {
    history.push('/receipts/import');
  };

  // Handle the export button click.
  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'sale_receipt' });
  };
  // Handle print button click.
  const handlePrintButtonClick = () => {
    downloadExportPdf({ resource: 'SaleReceipt' });
  };
  // Handle customize button click.
  const handleCustomizeBtnClick = () => {
    openDrawer(DRAWERS.BRANDING_TEMPLATES, { resource: 'SaleReceipt' });
  };

  /**
   * Opens receipt preferences from the list toolbar.
   */
  const handlePreferencesClick = () => {
    history.push('/preferences/receipts');
  };

  const { openBulkDeleteDialog, isValidatingBulkDeleteReceipts } =
    useBulkDeleteReceiptsDialog();

  if (!isEmpty(receiptSelectedRows)) {
    const handleBulkDelete = () => {
      openBulkDeleteDialog(receiptSelectedRows);
    };
    return (
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleBulkDelete}
            disabled={isValidatingBulkDeleteReceipts}
          />
        </NavbarGroup>
      </DashboardActionsBar>
    );
  }

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <DashboardActionViewsList
          resourceName={'receipts'}
          allMenuItem={true}
          allMenuItemText={<T id={'all'} />}
          views={receiptsViews}
          onChange={handleTabChange}
        />

        <NavbarDivider />
        <Can I={SaleReceiptAction.Create} a={AbilitySubject.Receipt}>
          <Button
            className={Classes.MINIMAL}
            icon={<PlusIcon />}
            text={<T id={'new_receipt'} />}
            onClick={onClickNewReceipt}
          />
        </Can>
        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: receiptsFilterConditions,
            defaultFieldKey: 'reference_no',
            fields: fields,
            onFilterChange: (filterConditions: any) => {
              setReceiptsTableState({ filterRoles: filterConditions });
            },
          }}
        >
          <DashboardFilterButton
            conditionsCount={receiptsFilterConditions.length}
          />
        </AdvancedFilterPopover>

        <If condition={false}>
          <Button
            className={Classes.MINIMAL}
            icon={<TrashIcon />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
          />
        </If>
        <Button
          className={Classes.MINIMAL}
          icon={<PrinterIcon />}
          text={<T id={'print'} />}
          onClick={handlePrintButtonClick}
        />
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
          showMenuIcons
          initialValue={receiptsTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) => setReceiptsTableState({ searchKeyword })}
          isLoading={isReceiptsFetching}
        />
        <DashboardPreferencesButton
          aria-label={intl.get(
            canManagePreferences ? 'preferences' : 'customize_templates',
          )}
        >
          <MenuItem
            icon={<PencilIcon />}
            text={<T id="customize_templates" />}
            onClick={handleCustomizeBtnClick}
          />
          {canManagePreferences && (
            <>
              <MenuDivider />
              <MenuItem
                icon={<GearIcon />}
                text={<T id="preferences" />}
                onClick={handlePreferencesClick}
              />
            </>
          )}
        </DashboardPreferencesButton>
        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<ArrowsCwIcon size={14} />}
          onClick={handleRefreshBtnClick}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const ReceiptActionsBar = FF.pipe(
  ReceiptActionsBarInner,
  withDrawerActions,
  withDialogActions,
  withReceipts(({ receiptTableState, receiptSelectedRows }) => ({
    searchKeyword: receiptTableState.searchKeyword,
    receiptsFilterConditions: receiptTableState.filterRoles,
    receiptSelectedRows,
  })),
  withReceiptsActions,
);
