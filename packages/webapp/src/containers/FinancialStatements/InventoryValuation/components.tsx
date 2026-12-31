import {
  Classes,
  Intent,
  Menu,
  MenuItem,
  ProgressBar,
  Text,
} from '@blueprintjs/core';
import classNames from 'classnames';
import { FinancialLoadingBar } from '../FinancialLoadingBar';
import { useInventoryValuationContext } from './InventoryValuationProvider';
import { AppToaster, If, Stack } from '@/components';
import {
  useInventoryValuationCsvExport,
  useInventoryValuationXlsxExport,
} from '@/hooks/query';

/** Shows progress while the inventory valuation report is being fetched. */
export function InventoryValuationLoadingBar() {
  const { isFetching } = useInventoryValuationContext();

  return (
    <If condition={isFetching}>
      <FinancialLoadingBar />
    </If>
  );
}

/**
 * Retrieves the inventory valuation sheet export menu.
 * @returns {JSX.Element}
 */
export const InventoryValuationExportMenu = () => {
  const commonToastConfig = {
    isCloseButtonShown: true,
    timeout: 2000,
  };
  const { httpQuery } = useInventoryValuationContext();

  /** Shows the current status of an inventory valuation export. */
  const renderToast = (done: boolean) => {
    return (
      <Stack spacing={8}>
        <Text>
          {done
            ? 'The report has been exported successfully.'
            : 'Exporting the report…'}
        </Text>
        <ProgressBar
          className={classNames('toast-progress', {
            [Classes.PROGRESS_NO_STRIPES]: done,
          })}
          intent={done ? Intent.SUCCESS : Intent.PRIMARY}
          value={done ? 1 : undefined}
        />
      </Stack>
    );
  };

  const { mutateAsync: xlsxExport } =
    useInventoryValuationXlsxExport(httpQuery);
  const { mutateAsync: csvExport } = useInventoryValuationCsvExport(httpQuery);

  /** Updates the export notification when the download finishes. */
  const runExport = async (mutate: () => Promise<unknown>) => {
    const key = AppToaster.show({
      message: renderToast(false),
      ...commonToastConfig,
      timeout: 0,
    });
    try {
      await mutate();
      AppToaster.show(
        { message: renderToast(true), ...commonToastConfig },
        key,
      );
    } catch {
      AppToaster.dismiss(key);
    }
  };

  /** Downloads the filtered inventory valuation as a CSV file. */
  const handleCsvExportBtnClick = () => runExport(csvExport);
  /** Downloads the filtered inventory valuation as an Excel workbook. */
  const handleXlsxExportBtnClick = () => runExport(xlsxExport);

  return (
    <Menu>
      <MenuItem
        text={'XLSX (Microsoft Excel)'}
        onClick={handleXlsxExportBtnClick}
      />
      <MenuItem text={'CSV'} onClick={handleCsvExportBtnClick} />
    </Menu>
  );
};
