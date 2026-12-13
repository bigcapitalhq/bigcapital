import {
  AnchorButton,
  Button,
  Dialog,
  Menu,
  MenuItem,
  Popover,
} from '@blueprintjs/core';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import {
  AppToaster,
  FormattedMessage as T,
  Icon,
  PdfDocumentPreview,
} from '@/components';
import { CLASSES } from '@/constants/classes';
import { downloadFile } from '@/hooks/useDownloadFile';
import { usePdfDocument } from '@/hooks/useRequestPdf';

interface ExportActionsProps {
  disabled: boolean;
  filename: string;
  errorMessage: string;
  downloads: {
    csv: () => Promise<string>;
    xlsx: () => Promise<Blob>;
    pdf: () => Promise<Blob>;
  };
}

export function FinancialReportExportActions({
  downloads,
  filename,
  errorMessage,
  disabled,
}: ExportActionsProps) {
  const [isPrinting, setIsPrinting] = useState(false);
  const { isPending, mutate: exportReport } = useMutation({
    mutationFn: async (format: 'csv' | 'xlsx') => {
      if (format === 'csv') {
        const csv = await downloads.csv();
        downloadFile(
          csv,
          `${filename}.csv`,
          'text/csv;charset=utf-8',
          '\uFEFF',
        );
      } else {
        const xlsx = await downloads.xlsx();
        downloadFile(xlsx, `${filename}.xlsx`, xlsx.type);
      }
    },
    onError: () => {
      AppToaster.show({ intent: 'danger', message: errorMessage });
    },
  });

  return (
    <>
      <Button
        minimal
        disabled={disabled}
        icon={<Icon icon="print-16" iconSize={16} />}
        text={<T id="print" />}
        onClick={() => setIsPrinting(true)}
      />
      <Popover
        minimal
        placement="bottom-start"
        disabled={disabled || isPending}
        content={
          <Menu>
            <MenuItem
              text={<T id="report.xlsx" />}
              onClick={() => exportReport('xlsx')}
            />
            <MenuItem text="CSV" onClick={() => exportReport('csv')} />
          </Menu>
        }
      >
        <Button
          minimal
          disabled={disabled}
          loading={isPending}
          icon={<Icon icon="file-export-16" iconSize={16} />}
          text={<T id="export" />}
        />
      </Popover>
      {isPrinting && (
        <FinancialReportPdfDialog
          fetchPdf={downloads.pdf}
          pdfFilename={`${filename}.pdf`}
          onClose={() => setIsPrinting(false)}
        />
      )}
    </>
  );
}

function FinancialReportPdfDialog({
  fetchPdf,
  pdfFilename,
  onClose,
}: {
  fetchPdf: () => Promise<Blob>;
  pdfFilename: string;
  onClose: () => void;
}) {
  const { pdfUrl, filename, isLoaded, isError } = usePdfDocument(async () => ({
    blob: await fetchPdf(),
    filename: pdfFilename,
  }));

  useEffect(() => {
    if (pdfUrl) {
      return () => URL.revokeObjectURL(pdfUrl);
    }
  }, [pdfUrl]);

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={intl.get('pdf_preview.dialog.title')}
      className={CLASSES.DIALOG_PDF_PREVIEW}
      style={{ width: 'min(1000px, calc(100vw - 40px))' }}
    >
      <div className="dialog__header-actions">
        <AnchorButton
          href={pdfUrl || undefined}
          target="_blank"
          rel="noreferrer"
          disabled={!isLoaded}
          minimal
          outlined
        >
          <T id="pdf_preview.preview.button" />
        </AnchorButton>
        <AnchorButton
          href={pdfUrl || undefined}
          download={filename}
          disabled={!isLoaded}
          minimal
          outlined
        >
          <T id="pdf_preview.download.button" />
        </AnchorButton>
      </div>
      <PdfDocumentPreview
        url={pdfUrl}
        width="100%"
        height={760}
        isLoading={!isLoaded && !isError}
        isError={isError}
      />
    </Dialog>
  );
}
