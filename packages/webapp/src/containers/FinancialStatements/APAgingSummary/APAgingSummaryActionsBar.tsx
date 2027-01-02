import {
  NavbarDivider,
  NavbarGroup,
  Classes,
  Button,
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
import { useAPAgingSummaryContext } from './APAgingSummaryProvider';
import { APAgingSummaryExportMenu } from './components';
import { withAPAgingSummary } from './withAPAgingSummary';
import {
  withAPAgingSummaryActions,
  WithAPAgingSummaryActionsProps,
} from './withAPAgingSummaryActions';
import { DashboardActionsBar, FormattedMessage as T } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { DialogsName } from '@/constants/dialogs';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import { saveInvoke } from '@/utils';

interface APAgingSummaryActionsBarOwnProps {
  reportSettings: object;
  numberFormat: Record<string, unknown>;
  onNumberFormatSubmit: (numberFormat: Record<string, unknown>) => void;
}

type APAgingSummaryActionsBarProps = {
  isFilterDrawerOpen: boolean;
} & Pick<WithAPAgingSummaryActionsProps, 'toggleAPAgingSummaryFilterDrawer'> &
  WithDialogActionsProps &
  APAgingSummaryActionsBarOwnProps;

function APAgingSummaryActionsBarInner({
  isFilterDrawerOpen,
  toggleAPAgingSummaryFilterDrawer: toggleFilterDrawerDisplay,
  openDialog,
  reportSettings,
  numberFormat,
  onNumberFormatSubmit,
}: APAgingSummaryActionsBarProps) {
  const { isAPAgingFetching, refetch } = useAPAgingSummaryContext();

  const handleFilterToggleClick = () => {
    toggleFilterDrawerDisplay();
  };

  const handleRecalculateReport = () => {
    refetch();
  };

  const handleNumberFormatSubmit = (numberFormat: Record<string, unknown>) => {
    saveInvoke(onNumberFormatSubmit, numberFormat);
  };

  const handlePrintBtnClick = () => {
    openDialog(DialogsName.APAgingSummaryPdfPreview);
  };

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <Button
          className={classNames(Classes.MINIMAL, 'button--gray-highlight')}
          text={<T id={'recalc_report'} />}
          onClick={handleRecalculateReport}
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
          onClick={handleFilterToggleClick}
          active={isFilterDrawerOpen}
        />
        <NavbarDivider />
        <Popover
          content={
            <NumberFormatDropdown
              numberFormat={numberFormat}
              onSubmit={handleNumberFormatSubmit}
              submitDisabled={isAPAgingFetching}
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
          content={<APAgingSummaryExportMenu />}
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

export const APAgingSummaryActionsBar = FF.pipe(
  APAgingSummaryActionsBarInner,
  withDialogActions,
  withAPAgingSummary(({ APAgingSummaryFilterDrawer }) => ({
    isFilterDrawerOpen: APAgingSummaryFilterDrawer,
  })),
  withAPAgingSummaryActions,
);
