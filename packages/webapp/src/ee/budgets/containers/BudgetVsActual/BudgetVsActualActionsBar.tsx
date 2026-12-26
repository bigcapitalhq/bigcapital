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
import { useBudgetVsActualContext } from './BudgetVsActualBoot';
import { BudgetVsActualExportMenu } from './components';
import {
  withBudgetVsActual,
  WithBudgetVsActualProps,
} from './withBudgetVsActual';
import {
  withBudgetVsActualActions,
  WithBudgetVsActualActionsProps,
} from './withBudgetVsActualActions';
import { DashboardActionsBar, FormattedMessage as T } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { DialogsName } from '@/constants/dialogs';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import { saveInvoke } from '@/utils';

interface BudgetVsActualActionsBarOwnProps {
  numberFormat: Record<string, unknown>;
  onNumberFormatSubmit: (values: Record<string, unknown>) => void;
}

type BudgetVsActualActionsBarProps = Pick<
  WithBudgetVsActualProps,
  'budgetVsActualFilter'
> &
  Pick<WithBudgetVsActualActionsProps, 'toggleBudgetVsActualFilterDrawer'> &
  WithDialogActionsProps &
  BudgetVsActualActionsBarOwnProps;

/**
 * Budget vs actual - actions bar.
 */
function BudgetVsActualActionsBarInner({
  // #withBudgetVsActual
  budgetVsActualFilter,

  // #withBudgetVsActualActions
  toggleBudgetVsActualFilterDrawer: toggleFilterDrawer,

  // #withDialogActions
  openDialog,

  // #ownProps
  numberFormat,
  onNumberFormatSubmit,
}: BudgetVsActualActionsBarProps) {
  const { isLoading, refetchBudgetVsActual } = useBudgetVsActualContext();

  // Handle filter toggle click.
  const handleFilterToggleClick = () => {
    toggleFilterDrawer();
  };
  // Handle re-calculate the report button.
  const handleRecalcReport = () => {
    refetchBudgetVsActual();
  };
  // Handle number format form submit.
  const handleNumberFormatSubmit = (values: Record<string, unknown>) => {
    saveInvoke(onNumberFormatSubmit, values);
  };
  // Handle the print button click.
  const handlePrintBtnClick = () => {
    openDialog(DialogsName.BudgetVsActualPdfPreview);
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
            !budgetVsActualFilter ? (
              <T id={'customize_report'} />
            ) : (
              <T id={'hide_customizer'} />
            )
          }
          onClick={handleFilterToggleClick}
          active={budgetVsActualFilter}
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
          content={<BudgetVsActualExportMenu />}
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
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const BudgetVsActualActionsBar = FF.pipe(
  BudgetVsActualActionsBarInner,
  withDialogActions,
  withBudgetVsActualActions,
  withBudgetVsActual(({ budgetVsActualFilter }) => ({
    budgetVsActualFilter,
  })),
);
