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
import { InventoryValuationExportMenu } from './components';
import { useInventoryValuationContext } from './InventoryValuationProvider';
import { withInventoryValuation } from './withInventoryValuation';
import {
  withInventoryValuationActions,
  WithInventoryValuationActionsProps,
} from './withInventoryValuationActions';
import { DashboardActionsBar, FormattedMessage as T } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { DialogsName } from '@/constants/dialogs';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import { saveInvoke } from '@/utils';

interface InventoryValuationActionsBarOwnProps {
  reportSettings: object;
  numberFormat: Record<string, unknown>;
  onNumberFormatSubmit: (values: Record<string, unknown>) => void;
}

type InventoryValuationActionsBarProps = {
  isFilterDrawerOpen: boolean;
} & Pick<
  WithInventoryValuationActionsProps,
  'toggleInventoryValuationFilterDrawer'
> &
  WithDialogActionsProps &
  InventoryValuationActionsBarOwnProps;

function InventoryValuationActionsBarInner({
  // #withInventoryValuation
  isFilterDrawerOpen,

  // #withInventoryValuationActions
  toggleInventoryValuationFilterDrawer,

  // #withDialogActions
  openDialog,

  // #ownProps
  reportSettings,
  numberFormat,
  onNumberFormatSubmit,
}: InventoryValuationActionsBarProps) {
  const { refetchSheet, isLoading } = useInventoryValuationContext();

  // Handles filter toggle click.
  const handleFilterToggleClick = () => {
    toggleInventoryValuationFilterDrawer();
  };

  // Handles re-calc button click.
  const handleRecalculateReport = () => {
    refetchSheet();
  };

  // Handles number format submit.
  const handleNumberFormatSubmit = (values: Record<string, unknown>) => {
    saveInvoke(onNumberFormatSubmit, values);
  };

  // Handles the print button click.
  const handlePrintBtnClick = () => {
    openDialog(DialogsName.InventoryValuationPdfPreview);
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
              submitDisabled={isLoading}
            />
          }
          interactionKind={PopoverInteractionKind.CLICK}
          position={Position.BOTTOM_LEFT}
          minimal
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
          content={<InventoryValuationExportMenu />}
          interactionKind={PopoverInteractionKind.CLICK}
          position={Position.BOTTOM_LEFT}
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

export const InventoryValuationActionsBar = FF.pipe(
  InventoryValuationActionsBarInner,
  withDialogActions,
  withInventoryValuationActions,
  withInventoryValuation(({ inventoryValuationDrawerFilter }) => ({
    isFilterDrawerOpen: inventoryValuationDrawerFilter,
  })),
);
