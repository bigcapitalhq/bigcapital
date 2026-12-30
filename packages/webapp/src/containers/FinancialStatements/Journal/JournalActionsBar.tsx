import {
  NavbarGroup,
  Button,
  Classes,
  NavbarDivider,
  Popover,
  PopoverInteractionKind,
  Position,
} from '@blueprintjs/core';
import {
  ArrowsCwIcon,
  DigitsOneTwoThreeIcon,
  FileArrowOutIcon,
  GearIcon,
  PrinterIcon,
} from '@blueprintjs/icons/next';
import classNames from 'classnames';
import * as FF from 'fp-ts/function';
import React from 'react';
import { CustomReportActions } from '../CustomReports/CustomReportActions';
import { JournalSheetExportMenu } from './components';
import { useJournalSheetContext } from './JournalProvider';
import { withJournal } from './withJournal';
import { withJournalActions } from './withJournalActions';
import type { WithJournalActionsProps } from './withJournalActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import { DashboardActionsBar, FormattedMessage as T } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { DialogsName } from '@/constants/dialogs';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { saveInvoke } from '@/utils';

interface JournalActionsBarOwnProps {
  reportSettings: object;
  numberFormat: Record<string, unknown>;
  onNumberFormatSubmit: (values: Record<string, unknown>) => void;
}

type JournalActionsBarProps = {
  isFilterDrawerOpen: boolean;
} & Pick<WithJournalActionsProps, 'toggleJournalSheetFilter'> &
  WithDialogActionsProps &
  JournalActionsBarOwnProps;

/**
 * Journal sheeet - Actions bar.
 */
function JournalActionsBarInner({
  // #withJournal
  isFilterDrawerOpen,

  // #withJournalActions
  toggleJournalSheetFilter,

  // #withDialogActions
  openDialog,

  // #ownProps
  reportSettings,
  numberFormat,
  onNumberFormatSubmit,
}: JournalActionsBarProps) {
  const { refetchSheet, isLoading } = useJournalSheetContext();

  // Handle filter toggle click.
  const handleFilterToggleClick = () => {
    toggleJournalSheetFilter();
  };

  // Handle re-calc the report.
  const handleRecalcReport = () => {
    refetchSheet();
  };

  // Handle number format form submit.
  const handleNumberFormatSubmit = (values: Record<string, unknown>) => {
    saveInvoke(onNumberFormatSubmit, values);
  };

  // Handle the print button click.
  const handlePrintBtnClick = () => {
    openDialog(DialogsName.JournalPdfPreview);
  };

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <Button
          className={classNames(Classes.MINIMAL, 'button--gray-highlight')}
          text={<T id={'recalc_report'} />}
          onClick={handleRecalcReport}
          icon={<ArrowsCwIcon />}
        />
        <NavbarDivider />

        <Button
          className={classNames(Classes.MINIMAL, 'button--table-views')}
          icon={<GearIcon />}
          text={
            isFilterDrawerOpen ? (
              <T id={'hide_customizer'} />
            ) : (
              <T id={'customize_report'} />
            )
          }
          active={isFilterDrawerOpen}
          onClick={handleFilterToggleClick}
        />
        <NavbarDivider />

        <Popover
          content={
            <NumberFormatDropdown
              numberFormat={numberFormat}
              onSubmit={handleNumberFormatSubmit}
              submitDisabled={isLoading}
            />
          }
          minimal={true}
          interactionKind={PopoverInteractionKind.CLICK}
          position={Position.BOTTOM_LEFT}
        >
          <Button
            className={classNames(Classes.MINIMAL, 'button--filter')}
            text={<T id={'format'} />}
            icon={<DigitsOneTwoThreeIcon />}
          />
        </Popover>
        <NavbarDivider />

        <Button
          className={Classes.MINIMAL}
          icon={<PrinterIcon />}
          text={<T id={'print'} />}
          onClick={handlePrintBtnClick}
        />
        <Popover
          content={<JournalSheetExportMenu />}
          interactionKind={PopoverInteractionKind.CLICK}
          placement="bottom-start"
          minimal
        >
          <Button
            className={Classes.MINIMAL}
            icon={<FileArrowOutIcon />}
            text={<T id={'export'} />}
          />
        </Popover>
        <CustomReportActions settings={reportSettings} />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const JournalActionsBar = FF.pipe(
  JournalActionsBarInner,
  withDialogActions,
  withJournalActions,
  withJournal(({ journalSheetDrawerFilter }) => ({
    isFilterDrawerOpen: journalSheetDrawerFilter,
  })),
);
