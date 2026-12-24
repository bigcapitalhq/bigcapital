import { AnchorButton } from '@blueprintjs/core';
import { useCustomersTransactionsContext } from '../../CustomersTransactionsProvider';
import {
  DialogContent,
  PdfDocumentPreview,
  FormattedMessage as T,
} from '@/components';
import { useReportPrintPreview } from '@/containers/FinancialStatements/useReportPrintPreview';
import { useCustomersTransactionsPdfExport } from '@/hooks/query';

export function CustomerTransactionsPdfDialogContent() {
  const { httpQuery } = useCustomersTransactionsContext();
  const { isLoading, pdfUrl } = useCustomersTransactionsPdfExport(httpQuery);
  const trackDownload = useReportPrintPreview(pdfUrl);

  return (
    <DialogContent>
      <div className="dialog__header-actions">
        <AnchorButton
          href={pdfUrl}
          target={'__blank'}
          minimal={true}
          outlined={true}
        >
          <T id={'pdf_preview.preview.button'} />
        </AnchorButton>

        <AnchorButton
          href={pdfUrl}
          download={'customer-transactions.pdf'}
          onClick={trackDownload}
          minimal={true}
          outlined={true}
        >
          <T id={'pdf_preview.download.button'} />
        </AnchorButton>
      </div>

      <PdfDocumentPreview
        height={760}
        width={1000}
        isLoading={isLoading}
        url={pdfUrl}
      />
    </DialogContent>
  );
}
