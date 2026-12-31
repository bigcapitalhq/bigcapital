import {
  Classes,
  Intent,
  Menu,
  MenuItem,
  ProgressBar,
  Text,
} from '@blueprintjs/core';
import classNames from 'classnames';
import { AppToaster, Stack } from '@/components';

interface ContactBalanceSummaryExportMenuProps {
  csvExport: () => Promise<void>;
  xlsxExport: () => Promise<void>;
}

/** Shows the download progress and completion message for either export format. */
function exportToast(done: boolean) {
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
}

/** Updates the progress toast when the selected report finishes downloading. */
async function runExport(download: () => Promise<void>) {
  const key = AppToaster.show({
    message: exportToast(false),
    isCloseButtonShown: true,
    timeout: 0,
  });
  try {
    await download();
    AppToaster.show(
      { message: exportToast(true), isCloseButtonShown: true, timeout: 2000 },
      key,
    );
  } catch {
    AppToaster.dismiss(key);
  }
}

/** Offers Excel and CSV downloads of the current customer or vendor balances. */
export function ContactBalanceSummaryExportMenu({
  csvExport,
  xlsxExport,
}: ContactBalanceSummaryExportMenuProps) {
  /** Downloads the balance summary as a spreadsheet. */
  const handleXlsxExport = () => runExport(xlsxExport);
  /** Downloads the balance summary as a CSV file. */
  const handleCsvExport = () => runExport(csvExport);

  return (
    <Menu>
      <MenuItem text="XLSX (Microsoft Excel)" onClick={handleXlsxExport} />
      <MenuItem text="CSV" onClick={handleCsvExport} />
    </Menu>
  );
}
