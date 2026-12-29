import {
  Button,
  Classes,
  NavbarDivider,
  NavbarGroup,
  Alignment,
  Intent,
  MenuDivider,
  MenuItem,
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
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useCreditNoteListContext } from './CreditNotesListProvider';
import { useBulkDeleteCreditNotesDialog } from './hooks/use-bulk-delete-credit-notes-dialog';
import { withCreditNotes } from './withCreditNotes';
import { withCreditNotesActions } from './withCreditNotesActions';
import type { WithCreditNotesProps } from './withCreditNotes';
import type { WithCreditNotesActionsProps } from './withCreditNotesActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import {
  Can,
  FormattedMessage as T,
  DashboardActionViewsList,
  AdvancedFilterPopover,
  DashboardFilterButton,
  DashboardRowsHeightButton,
  DashboardActionsBar,
  DashboardSearchButton,
  DashboardPreferencesButton,
} from '@/components';
import {
  CreditNoteAction,
  AbilitySubject,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useSaveSettings } from '@/hooks/query';
import { useDownloadExportPdf } from '@/hooks/query/FinancialReports/use-export-pdf';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

interface CreditNotesActionsBarProps
  extends Pick<WithCreditNotesProps, 'creditNotesSelectedRows'>,
    WithCreditNotesActionsProps,
    WithDialogActionsProps,
    WithDrawerActionsProps {
  searchKeyword?: string;
  creditNoteFilterRoles: any[];
}

function CreditNotesActionsBarInner({
  searchKeyword = '',
  creditNoteFilterRoles,
  creditNotesSelectedRows,
  setCreditNotesTableState,
  openDialog,
  openDrawer,
}: CreditNotesActionsBarProps) {
  const { mutateAsync: saveSettings } = useSaveSettings();

  const history = useHistory();
  const canManagePreferences = useAbilityContext().can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );

  const {
    CreditNotesView,
    fields,
    refresh,
    creditNoteSettings,
    isCreditNotesFetching,
  } = useCreditNoteListContext();
  const creditNoteTableSize = creditNoteSettings?.tableSize as
    | string
    | undefined;

  const { downloadAsync: downloadExportPdf } = useDownloadExportPdf();

  const handleTabChange = (view: { slug?: string } | null) => {
    setCreditNotesTableState({ viewSlug: view ? view.slug : null });
  };

  const handleClickNewCreateNote = () => {
    history.push('/credit-notes/new');
  };

  const handleRefreshBtnClick = () => {
    refresh();
  };
  const handleTableRowSizeChange = (size: any) => {
    saveSettings({
      options: [{ group: 'creditNote', key: 'tableSize', value: size }],
    });
  };
  const handleImportBtnClick = () => {
    history.push('/credit-notes/import');
  };
  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'credit_note' });
  };
  const handlePrintBtnClick = () => {
    downloadExportPdf({ resource: 'CreditNote' });
  };
  const handleCustomizeBtnClick = () => {
    openDrawer(DRAWERS.BRANDING_TEMPLATES, { resource: 'CreditNote' });
  };

  /**
   * Opens credit note preferences from the list toolbar.
   */
  const handlePreferencesClick = () => {
    history.push('/preferences/credit-notes');
  };

  const { openBulkDeleteDialog, isValidatingBulkDeleteCreditNotes } =
    useBulkDeleteCreditNotesDialog();

  if (!isEmpty(creditNotesSelectedRows)) {
    const handleBulkDelete = () => {
      openBulkDeleteDialog(creditNotesSelectedRows);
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
            disabled={isValidatingBulkDeleteCreditNotes}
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
          resourceName={'credit_notes'}
          views={CreditNotesView}
          onChange={handleTabChange}
        />
        <NavbarDivider />
        <Can I={CreditNoteAction.Create} a={AbilitySubject.CreditNote}>
          <Button
            className={Classes.MINIMAL}
            icon={<PlusIcon />}
            text={<T id={'credit_note.label.new_credit_note'} />}
            onClick={handleClickNewCreateNote}
          />
        </Can>
        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: creditNoteFilterRoles,
            defaultFieldKey: 'created_at',
            fields: fields,
            onFilterChange: (filterConditions: any) => {
              setCreditNotesTableState({ filterRoles: filterConditions });
            },
          }}
        >
          <DashboardFilterButton
            conditionsCount={creditNoteFilterRoles.length}
          />
        </AdvancedFilterPopover>

        <Button
          className={Classes.MINIMAL}
          icon={<PrinterIcon />}
          text={<T id={'print'} />}
          onClick={handlePrintBtnClick}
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
          initialValue={creditNoteTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) =>
            setCreditNotesTableState({ searchKeyword })
          }
          isLoading={isCreditNotesFetching}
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

export const CreditNotesActionsBar = FF.pipe(
  CreditNotesActionsBarInner,
  withDrawerActions,
  withDialogActions,
  withCreditNotes(({ creditNoteTableState, creditNotesSelectedRows }) => ({
    searchKeyword: creditNoteTableState.searchKeyword,
    creditNoteFilterRoles: creditNoteTableState.filterRoles,
    creditNotesSelectedRows,
  })),
  withCreditNotesActions,
);
