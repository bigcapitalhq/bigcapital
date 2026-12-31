import intl from 'react-intl-universal';
import { AgingSummaryTable } from '../AgingSummary/AgingSummaryTable';
import { useARAgingSummaryContext } from './ARAgingSummaryProvider';

interface ARAgingSummaryTableProps {
  organizationName: string;
}

/** Displays receivable balances by aging period. */
export function ARAgingSummaryTable({
  organizationName,
}: ARAgingSummaryTableProps) {
  const { ARAgingSummary } = useARAgingSummaryContext();

  return (
    <AgingSummaryTable
      reportId="ar-aging"
      companyName={organizationName}
      sheetType={intl.get('receivable_aging_summary')}
      report={ARAgingSummary}
    />
  );
}
