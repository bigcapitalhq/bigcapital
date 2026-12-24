import { AnchorButton } from '@blueprintjs/core';
import React from 'react';
import { useJournalSheetContext } from '../../JournalProvider';
import {
  DialogContent,
  PdfDocumentPreview,
  FormattedMessage as T,
} from '@/components';
import { useReportPrintPreview } from '@/containers/FinancialStatements/useReportPrintPreview';
import { useJournalSheetPdf } from '@/hooks/query';

interface JournalPdfDialogContentProps {
  dialogName: string;
}

export function JournalPdfDialogContent({
  dialogName,
}: JournalPdfDialogContentProps) {
  const { httpQuery } = useJournalSheetContext();
  const { isLoading, pdfUrl } = useJournalSheetPdf(httpQuery as any);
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
          download={'journal.pdf'}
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
