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
import * as FF from 'fp-ts/function';
import { isEmpty } from 'lodash';
import React from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useBulkDeleteInvoicesDialog } from '../hooks/use-bulk-delete-accounts-dialog';
import { useInvoicesListContext } from './InvoicesListProvider';
import { withInvoiceActions } from './withInvoiceActions';
import { withInvoices } from './withInvoices';
import type { WithInvoiceActionsProps } from './withInvoiceActions';
import type { WithInvoicesProps } from './withInvoices';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import {
  Can,
  DashboardActionViewsList,
  Icon,
  FormattedMessage as T,
  AdvancedFilterPopover,
  DashboardFilterButton,
  DashboardRowsHeightButton,
  DashboardActionsBar,
  DashboardSearchButton,
  DashboardPreferencesButton,
} from '@/components';
import {
  SaleInvoiceAction,
  AbilitySubject,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useSaveSettings } from '@/hooks/query';
import { useDownloadExportPdf } from '@/hooks/query/FinancialReports/use-export-pdf';
import { useRefreshInvoices } from '@/hooks/query/invoices';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

interface InvoiceActionsBarProps
  extends Pick<WithInvoicesProps, 'invoicesSelectedRows'>,
    WithInvoiceActionsProps,
    WithDialogActionsProps,
    WithDrawerActionsProps {
  searchKeyword?: string;
  invoicesFilterRoles: any[];
}

function InvoiceActionsBar({
  searchKeyword = '',
  setInvoicesTableState,
  invoicesFilterRoles,
  invoicesSelectedRows = [],
  openDialog,
  openDrawer,
}: InvoiceActionsBarProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();

  const history = useHistory();
  const canManagePreferences = useAbilityContext().can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );
  const { openBulkDeleteDialog, isValidatingBulkDeleteInvoices } =
    useBulkDeleteInvoicesDialog();

  const { invoicesViews, invoicesFields, invoiceSettings, isInvoicesFetching } =
    useInvoicesListContext();
  const invoicesTableSize = invoiceSettings?.tableSize as string | undefined;

  const { downloadAsync: downloadExportPdf } = useDownloadExportPdf();

  const handleClickNewInvoice = () => {
    history.push('/invoices/new');
  };

  const { refresh } = useRefreshInvoices();

  const handleTabChange = (view: { slug?: string } | null) => {
    setInvoicesTableState({ viewSlug: view ? view.slug : null });
  };

  const handleRefreshBtnClick = () => {
    refresh();
  };

  const handleTableRowSizeChange = (size: any) => {
    saveSettings({
      options: [{ group: 'salesInvoices', key: 'tableSize', value: size }],
    });
  };

  const handleImportBtnClick = () => {
    history.push('/invoices/import');
  };

  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'sale_invoice' });
  };
  const handlePrintBtnClick = () => {
    downloadExportPdf({ resource: 'SaleInvoice' });
  };

  const handleCustomizeBtnClick = () => {
    openDrawer(DRAWERS.BRANDING_TEMPLATES, { resource: 'SaleInvoice' });
  };

  /** Opens invoice preferences from the list toolbar. */
  const handlePreferencesClick = () => {
    history.push('/preferences/invoices');
  };

  const handleBulkDelete = () => {
    openBulkDeleteDialog(invoicesSelectedRows);
  };

  if (!isEmpty(invoicesSelectedRows)) {
    return (
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon="trash-16" iconSize={16} />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleBulkDelete}
            disabled={isValidatingBulkDeleteInvoices}
          />
        </NavbarGroup>
      </DashboardActionsBar>
    );
  }

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <DashboardActionViewsList
          allMenuItem={true}
          resourceName={'invoices'}
          views={invoicesViews}
          onChange={handleTabChange}
        />
        <NavbarDivider />
        <Can I={SaleInvoiceAction.Create} a={AbilitySubject.Invoice}>
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon={'plus'} />}
            text={<T id={'new_invoice'} />}
            onClick={handleClickNewInvoice}
          />
        </Can>
        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: invoicesFilterRoles,
            defaultFieldKey: 'invoice_no',
            fields: invoicesFields,
            onFilterChange: (filterConditions: any) => {
              setInvoicesTableState({ filterRoles: filterConditions });
            },
          }}
        >
          <DashboardFilterButton conditionsCount={invoicesFilterRoles.length} />
        </AdvancedFilterPopover>

        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<Icon icon={'print-16'} iconSize={16} />}
          text={<T id={'print'} />}
          onClick={handlePrintBtnClick}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<Icon icon={'file-import-16'} />}
          text={<T id={'import'} />}
          onClick={handleImportBtnClick}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<Icon icon={'file-export-16'} iconSize={16} />}
          text={<T id={'export'} />}
          onClick={handleExportBtnClick}
        />
        <NavbarDivider />
        <DashboardRowsHeightButton
          showMenuIcons
          initialValue={invoicesTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) => setInvoicesTableState({ searchKeyword })}
          isLoading={isInvoicesFetching}
        />
        <DashboardPreferencesButton
          aria-label={intl.get(
            canManagePreferences ? 'preferences' : 'customize_templates',
          )}
        >
          <MenuItem
            icon={<Icon icon="pen-18" />}
            text={<T id="customize_templates" />}
            onClick={handleCustomizeBtnClick}
          />
          {canManagePreferences && (
            <>
              <MenuDivider />
              <MenuItem
                icon={<Icon icon="settings-18" />}
                text={<T id="preferences" />}
                onClick={handlePreferencesClick}
              />
            </>
          )}
        </DashboardPreferencesButton>
        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<Icon icon="refresh-16" iconSize={14} />}
          onClick={handleRefreshBtnClick}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const InvoicesActionsBar = FF.pipe(
  InvoiceActionsBar,
  withDrawerActions,
  withDialogActions,
  withInvoices(({ invoicesTableState, invoicesSelectedRows }) => ({
    searchKeyword: invoicesTableState.searchKeyword,
    invoicesFilterRoles: invoicesTableState.filterRoles,
    invoicesSelectedRows,
  })),
  withInvoiceActions,
);
