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
import { useARAgingSummaryContext } from './ARAgingSummaryProvider';
import { ARAgingSummaryExportMenu } from './components';
import { withARAgingSummary } from './withARAgingSummary';
import {
  withARAgingSummaryActions,
  WithARAgingSummaryActionsProps,
} from './withARAgingSummaryActions';
import { DashboardActionsBar, FormattedMessage as T } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { DialogsName } from '@/constants/dialogs';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import { safeInvoke } from '@/utils';

interface ARAgingSummaryActionsBarOwnProps {
  reportSettings: object;
  numberFormat: Record<string, unknown>;
  onNumberFormatSubmit: (numberFormat: Record<string, unknown>) => void;
}

type ARAgingSummaryActionsBarProps = {
  isFilterDrawerOpen: boolean;
} & Pick<WithARAgingSummaryActionsProps, 'toggleARAgingSummaryFilterDrawer'> &
  WithDialogActionsProps &
  ARAgingSummaryActionsBarOwnProps;

function ARAgingSummaryActionsBarInner({
  isFilterDrawerOpen,
  toggleARAgingSummaryFilterDrawer: toggleDisplayFilterDrawer,
  openDialog,
  reportSettings,
  numberFormat,
  onNumberFormatSubmit,
}: ARAgingSummaryActionsBarProps) {
  const { isARAgingFetching, refetch } = useARAgingSummaryContext();

  const handleFilterToggleClick = () => {
    toggleDisplayFilterDrawer();
  };
  const handleRecalcReport = () => {
    refetch();
  };
  const handleNumberFormatSubmit = (numberFormat: Record<string, unknown>) => {
    safeInvoke(onNumberFormatSubmit, numberFormat);
  };
  const handlePrintBtnClick = () => {
    openDialog(DialogsName.ARAgingSummaryPdfPreview);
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
              <T id="hide_customizer" />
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
              submitDisabled={isARAgingFetching}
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
          content={<ARAgingSummaryExportMenu />}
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

export const ARAgingSummaryActionsBar = FF.pipe(
  ARAgingSummaryActionsBarInner,
  withDialogActions,
  withARAgingSummary(({ ARAgingSummaryFilterDrawer }) => ({
    isFilterDrawerOpen: ARAgingSummaryFilterDrawer,
  })),
  withARAgingSummaryActions,
);
