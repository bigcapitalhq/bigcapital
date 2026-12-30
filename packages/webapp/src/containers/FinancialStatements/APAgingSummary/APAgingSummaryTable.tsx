import intl from 'react-intl-universal';
import { AgingSummaryTable } from '../AgingSummary/AgingSummaryTable';
import { useAPAgingSummaryContext } from './APAgingSummaryProvider';

interface APAgingSummaryTableProps {
  organizationName: string;
}

/** Displays payable balances by aging period. */
export function APAgingSummaryTable({
  organizationName,
}: APAgingSummaryTableProps) {
  const { APAgingSummary } = useAPAgingSummaryContext();

  return (
    <AgingSummaryTable
      reportId="ap-aging"
      companyName={organizationName}
      sheetType={intl.get('payable_aging_summary')}
      report={APAgingSummary}
    />
  );
}
