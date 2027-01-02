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
import { SalesByItemsSheetExportMenu } from './components';
import { useSalesByItemsContext } from './SalesByItemProvider';
import { withSalesByItems } from './withSalesByItems';
import {
  withSalesByItemsActions,
  WithSalesByItemsActionsProps,
} from './withSalesByItemsActions';
import { DashboardActionsBar, FormattedMessage as T } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { DialogsName } from '@/constants/dialogs';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import { saveInvoke } from '@/utils';

interface SalesByItemsActionsBarOwnProps {
  reportSettings: object;
  numberFormat: Record<string, unknown>;
  onNumberFormatSubmit: (values: Record<string, unknown>) => void;
}

type SalesByItemsActionsBarProps = {
  salesByItemsDrawerFilter: boolean;
} & Pick<WithSalesByItemsActionsProps, 'toggleSalesByItemsFilterDrawer'> &
  WithDialogActionsProps &
  SalesByItemsActionsBarOwnProps;

function SalesByItemsActionsBarInner({
  // #withSalesByItems
  salesByItemsDrawerFilter,

  // #withSalesByItemsActions
  toggleSalesByItemsFilterDrawer,

  // #withDialogActions
  openDialog,

  // #ownProps
  reportSettings,
  numberFormat,
  onNumberFormatSubmit,
}: SalesByItemsActionsBarProps) {
  const { refetchSheet, isLoading } = useSalesByItemsContext();

  // Handle filter toggle click.
  const handleFilterToggleClick = () => {
    toggleSalesByItemsFilterDrawer();
  };
  // Handle re-calc button click.
  const handleRecalculateReport = () => {
    refetchSheet();
  };

  // Handle number format submit.
  const handleNumberFormatSubmit = (values: Record<string, unknown>) => {
    saveInvoke(onNumberFormatSubmit, values);
  };

  // Handle the print button click.
  const handlePrintBtnClick = () => {
    openDialog(DialogsName.SalesByItemsPdfPreview);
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
            salesByItemsDrawerFilter ? (
              <T id={'hide_customizer'} />
            ) : (
              <T id={'customize_report'} />
            )
          }
          active={salesByItemsDrawerFilter}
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

        <Button
          className={Classes.MINIMAL}
          icon={<PrinterIcon />}
          text={<T id={'print'} />}
          onClick={handlePrintBtnClick}
        />
        <Popover
          content={<SalesByItemsSheetExportMenu />}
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

export const SalesByItemsActionsBar = FF.pipe(
  SalesByItemsActionsBarInner,
  withDialogActions,
  withSalesByItemsActions,
  withSalesByItems(({ salesByItemsDrawerFilter }) => ({
    salesByItemsDrawerFilter,
  })),
);
