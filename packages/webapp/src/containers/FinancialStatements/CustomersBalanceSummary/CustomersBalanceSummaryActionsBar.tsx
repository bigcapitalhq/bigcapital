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
import { CustomReportActions } from '../CustomReports/CustomReportActions';
import { CustomerBalanceSummaryExportMenu } from './components';
import { useCustomersBalanceSummaryContext } from './CustomersBalanceSummaryProvider';
import { withCustomersBalanceSummary } from './withCustomersBalanceSummary';
import {
  withCustomersBalanceSummaryActions,
  WithCustomersBalanceSummaryActionsProps,
} from './withCustomersBalanceSummaryActions';
import { FormattedMessage as T, DashboardActionsBar } from '@/components';
import NumberFormatDropdown from '@/components/NumberFormatDropdown';
import { DialogsName } from '@/constants/dialogs';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import { saveInvoke } from '@/utils';

interface CustomersBalanceSummaryActionsBarOwnProps {
  reportSettings: object;
  numberFormat: Record<string, unknown>;
  onNumberFormatSubmit: (values: Record<string, unknown>) => void;
}

type CustomersBalanceSummaryActionsBarProps = {
  isFilterDrawerOpen: boolean;
} & Pick<
  WithCustomersBalanceSummaryActionsProps,
  'toggleCustomerBalanceFilterDrawer'
> &
  WithDialogActionsProps &
  CustomersBalanceSummaryActionsBarOwnProps;

function CustomersBalanceSummaryActionsBarInner({
  reportSettings,
  numberFormat,
  onNumberFormatSubmit,
  isFilterDrawerOpen,
  toggleCustomerBalanceFilterDrawer,
  openDialog,
}: CustomersBalanceSummaryActionsBarProps) {
  const { refetch, isCustomersBalanceLoading } =
    useCustomersBalanceSummaryContext();

  const handleFilterToggleClick = () => {
    toggleCustomerBalanceFilterDrawer();
  };

  const handleRecalcReport = () => {
    refetch();
  };

  const handleNumberFormatSubmit = (values: Record<string, unknown>) => {
    saveInvoke(onNumberFormatSubmit, values);
  };

  const handlePrintBtnClick = () => {
    openDialog(DialogsName.CustomerBalanceSummaryPdfPreview);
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
          onClick={handleFilterToggleClick}
          active={isFilterDrawerOpen}
        />
        <NavbarDivider />
        <Popover
          content={
            <NumberFormatDropdown
              numberFormat={numberFormat}
              onSubmit={handleNumberFormatSubmit}
              submitDisabled={isCustomersBalanceLoading}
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
          content={<CustomerBalanceSummaryExportMenu />}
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

export const CustomersBalanceSummaryActionsBar = FF.pipe(
  CustomersBalanceSummaryActionsBarInner,
  withDialogActions,
  withCustomersBalanceSummaryActions,
  withCustomersBalanceSummary(({ customersBalanceDrawerFilter }) => ({
    isFilterDrawerOpen: customersBalanceDrawerFilter,
  })),
);
