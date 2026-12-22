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
import { useEstimatesListContext } from './EstimatesListProvider';
import { useBulkDeleteEstimatesDialog } from './hooks/use-bulk-delete-estimates-dialog';
import { withEstimates } from './withEstimates';
import { withEstimatesActions } from './withEstimatesActions';
import type { WithEstimatesProps } from './withEstimates';
import type { WithEstimatesActionsProps } from './withEstimatesActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import {
  FormattedMessage as T,
  AdvancedFilterPopover,
  Icon,
  Can,
  DashboardActionViewsList,
  DashboardFilterButton,
  DashboardRowsHeightButton,
  DashboardActionsBar,
  DashboardSearchButton,
  DashboardPreferencesButton,
} from '@/components';
import {
  SaleEstimateAction,
  AbilitySubject,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useSaveSettings } from '@/hooks/query';
import { useRefreshEstimates } from '@/hooks/query/estimates';
import { useDownloadExportPdf } from '@/hooks/query/FinancialReports/use-export-pdf';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

interface EstimateActionsBarProps
  extends Pick<WithEstimatesProps, 'estimatesSelectedRows'>,
    WithEstimatesActionsProps,
    WithDialogActionsProps,
    WithDrawerActionsProps {
  searchKeyword?: string;
  estimatesFilterRoles: any[];
}

function EstimateActionsBar({
  searchKeyword = '',
  setEstimatesTableState,
  estimatesFilterRoles,
  estimatesSelectedRows = [],
  openDialog,
  openDrawer,
}: EstimateActionsBarProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();

  const history = useHistory();
  const canManagePreferences = useAbilityContext().can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );
  const { estimatesViews, fields, estimatesSettings, isEstimatesFetching } =
    useEstimatesListContext();
  const estimatesTableSize = estimatesSettings?.tableSize as string | undefined;
  const { downloadAsync: downloadExportPdf } = useDownloadExportPdf();

  const onClickNewEstimate = () => {
    history.push('/estimates/new');
  };
  const { refresh } = useRefreshEstimates();

  const handleTabChange = (view: { slug?: string } | null) => {
    setEstimatesTableState({
      viewSlug: view ? view.slug : null,
    });
  };
  const handleRefreshBtnClick = () => {
    refresh();
  };
  const handleTableRowSizeChange = (size: any) => {
    saveSettings({
      options: [{ group: 'salesEstimates', key: 'tableSize', value: size }],
    });
  };
  const handleImportBtnClick = () => {
    history.push('/estimates/import');
  };
  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'sale_estimate' });
  };
  const handlePrintBtnClick = () => {
    downloadExportPdf({ resource: 'SaleEstimate' });
  };
  const handleCustomizeBtnClick = () => {
    openDrawer(DRAWERS.BRANDING_TEMPLATES, { resource: 'SaleEstimate' });
  };

  /** Opens estimate preferences from the list toolbar. */
  const handlePreferencesClick = () => {
    history.push('/preferences/estimates');
  };

  const { openBulkDeleteDialog, isValidatingBulkDeleteEstimates } =
    useBulkDeleteEstimatesDialog();

  const handleBulkDelete = () => {
    openBulkDeleteDialog(estimatesSelectedRows);
  };

  if (!isEmpty(estimatesSelectedRows)) {
    return (
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon="trash-16" iconSize={16} />}
            text={<T id={'delete'} />}
            intent={Intent.DANGER}
            onClick={handleBulkDelete}
            disabled={isValidatingBulkDeleteEstimates}
          />
        </NavbarGroup>
      </DashboardActionsBar>
    );
  }

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <DashboardActionViewsList
          resourceName={'estimates'}
          allMenuItem={true}
          allMenuItemText={<T id={'all'} />}
          views={estimatesViews}
          onChange={handleTabChange}
        />
        <NavbarDivider />
        <Can I={SaleEstimateAction.Create} a={AbilitySubject.Estimate}>
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon={'plus'} />}
            text={<T id={'new_estimate'} />}
            onClick={onClickNewEstimate}
          />
        </Can>
        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: estimatesFilterRoles,
            defaultFieldKey: 'estimate_number',
            fields: fields,
            onFilterChange: (filterConditions: any) => {
              setEstimatesTableState({ filterRoles: filterConditions });
            },
          }}
        >
          <DashboardFilterButton
            conditionsCount={estimatesFilterRoles.length}
          />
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
          initialValue={estimatesTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />
      </NavbarGroup>

      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) =>
            setEstimatesTableState({ searchKeyword })
          }
          isLoading={isEstimatesFetching}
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

export const EstimatesActionsBar = FF.pipe(
  EstimateActionsBar,
  withDrawerActions,
  withDialogActions,
  withEstimates(({ estimatesTableState, estimatesSelectedRows }) => ({
    searchKeyword: estimatesTableState.searchKeyword,
    estimatesFilterRoles: estimatesTableState.filterRoles,
    estimatesSelectedRows: estimatesSelectedRows || [],
  })),
  withEstimatesActions,
);
