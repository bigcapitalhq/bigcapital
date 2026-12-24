import { AnchorButton } from '@blueprintjs/core';
import { useARAgingSummaryContext } from '../../ARAgingSummaryProvider';
import {
  DialogContent,
  PdfDocumentPreview,
  FormattedMessage as T,
} from '@/components';
import { useReportPrintPreview } from '@/containers/FinancialStatements/useReportPrintPreview';
import { useARAgingSummaryPdf } from '@/hooks/query';

export function ARAgingSummaryPdfDialogContent() {
  const { httpQuery } = useARAgingSummaryContext();
  const { isLoading, pdfUrl } = useARAgingSummaryPdf(httpQuery);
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
          download={'AR_aging_summary.pdf'}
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
