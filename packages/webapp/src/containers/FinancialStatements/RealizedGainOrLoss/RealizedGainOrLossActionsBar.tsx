import {
  NavbarGroup,
  NavbarDivider,
  Button,
  Classes,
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
import { withRealizedGainOrLoss } from './withRealizedGainOrLoss';
import {
  withRealizedGainOrLossActions,
  WithRealizedGainOrLossActionsProps,
} from './withRealizedGainOrLossActions';
import { DashboardActionsBar, FormattedMessage as T } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { saveInvoke } from '@/utils';

interface RealizedGainOrLossActionsBarOwnProps {
  numberFormat?: Record<string, unknown>;
  onNumberFormatSubmit?: (values: Record<string, unknown>) => void;
}

type RealizedGainOrLossActionsBarProps = {
  isFilterDrawerOpen: boolean;
} & Pick<
  WithRealizedGainOrLossActionsProps,
  'toggleRealizedGainOrLossFilterDrawer'
> &
  RealizedGainOrLossActionsBarOwnProps;

function RealizedGainOrLossActionsBarInner({
  isFilterDrawerOpen,
  toggleRealizedGainOrLossFilterDrawer,
  numberFormat,
  onNumberFormatSubmit,
}: RealizedGainOrLossActionsBarProps) {
  const handleFilterToggleClick = () => {
    toggleRealizedGainOrLossFilterDrawer();
  };

  const handleRecalculateReport = () => {};

  const handleNumberFormatSubmit = (values: Record<string, unknown>) =>
    saveInvoke(onNumberFormatSubmit, values);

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
              submitDisabled={false}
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
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowOutIcon />}
          text={<T id={'export'} />}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const RealizedGainOrLossActionsBar = FF.pipe(
  RealizedGainOrLossActionsBarInner,
  withRealizedGainOrLossActions,
  withRealizedGainOrLoss(({ realizedGainOrLossDrawerFilter }) => ({
    isFilterDrawerOpen: realizedGainOrLossDrawerFilter,
  })),
);
