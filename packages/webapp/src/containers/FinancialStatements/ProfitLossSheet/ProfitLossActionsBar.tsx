import {
  NavbarGroup,
  Button,
  Classes,
  NavbarDivider,
  Popover,
  Position,
  PopoverInteractionKind,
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
import { ProfitLossSheetExportMenu } from './components';
import { useProfitLossSheetContext } from './ProfitLossProvider';
import { withProfitLoss, WithProfitLossProps } from './withProfitLoss';
import {
  withProfitLossActions,
  WithProfitLossActionsProps,
} from './withProfitLossActions';
import { DashboardActionsBar, FormattedMessage as T } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { DialogsName } from '@/constants/dialogs';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import { saveInvoke } from '@/utils';

interface ProfitLossActionsBarOwnProps {
  reportSettings: object;
  numberFormat: Record<string, unknown>;
  onNumberFormatSubmit: (values: Record<string, unknown>) => void;
}

type ProfitLossActionsBarProps = Pick<
  WithProfitLossProps,
  'profitLossDrawerFilter'
> &
  Pick<WithProfitLossActionsProps, 'toggleProfitLossFilterDrawer'> &
  WithDialogActionsProps &
  ProfitLossActionsBarOwnProps;

function ProfitLossActionsBarInner({
  profitLossDrawerFilter,
  toggleProfitLossFilterDrawer: toggleFilterDrawer,
  openDialog,
  reportSettings,
  numberFormat,
  onNumberFormatSubmit,
}: ProfitLossActionsBarProps) {
  const { sheetRefetch, isLoading } = useProfitLossSheetContext();

  const handleFilterClick = () => {
    toggleFilterDrawer(true);
  };

  const handleRecalcReport = () => {
    sheetRefetch();
  };

  const handleNumberFormatSubmit = (values: Record<string, unknown>) => {
    saveInvoke(onNumberFormatSubmit, values);
  };

  const handlePrintBtnClick = () => {
    openDialog(DialogsName.ProfitLossSheetPdfPreview);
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
            profitLossDrawerFilter ? (
              <T id={'hide_customizer'} />
            ) : (
              <T id={'customize_report'} />
            )
          }
          onClick={handleFilterClick}
          active={profitLossDrawerFilter}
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

        <Button
          className={Classes.MINIMAL}
          icon={<PrinterIcon />}
          text={<T id={'print'} />}
          onClick={handlePrintBtnClick}
        />
        <Popover
          content={<ProfitLossSheetExportMenu />}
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

export const ProfitLossActionsBar = FF.pipe(
  ProfitLossActionsBarInner,
  withDialogActions,
  withProfitLossActions,
  withProfitLoss(({ profitLossDrawerFilter }) => ({ profitLossDrawerFilter })),
);
