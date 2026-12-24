import { AnchorButton } from '@blueprintjs/core';
import React from 'react';
import { useVendorsBalanceSummaryContext } from '../../VendorsBalanceSummaryProvider';
import {
  DialogContent,
  PdfDocumentPreview,
  FormattedMessage as T,
} from '@/components';
import { useReportPrintPreview } from '@/containers/FinancialStatements/useReportPrintPreview';
import { useVendorBalanceSummaryPdfExport } from '@/hooks/query';

export function VendorBalancePdfDialogContent() {
  const { httpQuery } = useVendorsBalanceSummaryContext();
  const { isLoading, pdfUrl } = useVendorBalanceSummaryPdfExport(httpQuery);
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
          download={'invoice.pdf'}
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
