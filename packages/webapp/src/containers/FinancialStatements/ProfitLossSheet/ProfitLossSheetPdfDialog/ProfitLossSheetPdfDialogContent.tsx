import { AnchorButton } from '@blueprintjs/core';
import { useProfitLossSheetContext } from '../ProfitLossProvider';
import type { ProfitLossPdfQuery } from '@bigcapital/sdk-ts';
import {
  DialogContent,
  PdfDocumentPreview,
  FormattedMessage as T,
} from '@/components';
import { useReportPrintPreview } from '@/containers/FinancialStatements/useReportPrintPreview';
import { useProfitLossSheetPdf } from '@/hooks/query';

export function ProfitLossSheetPdfDialogContent() {
  const { httpQuery } = useProfitLossSheetContext();
  const { isLoading, pdfUrl } = useProfitLossSheetPdf(
    httpQuery as ProfitLossPdfQuery,
  );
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
          download={'profit_loss_sheet.pdf'}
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
