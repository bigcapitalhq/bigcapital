import {
  AnchorButton,
  Button,
  Dialog,
  Menu,
  MenuItem,
  NavbarDivider,
  NavbarGroup,
  Popover,
} from '@blueprintjs/core';
import {
  ArrowsCwIcon,
  FileArrowOutIcon,
  GearIcon,
  PrinterIcon,
} from '@blueprintjs/icons/next';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { CustomReportActions } from './CustomReports/CustomReportActions';
import type { useReportExport } from '@/hooks/query/FinancialReports/use-report-export';
import { FormattedMessage as T, PdfDocumentPreview } from '@/components';
import { CLASSES } from '@/constants/classes';
import { usePdfDocument } from '@/hooks/useRequestPdf';

interface ReportActionsProps {
  reportSettings?: object;
  isFilterOpen: boolean;
  onToggleFilter: () => void;
  onRecalculate: () => void;
  exportActions: ReturnType<typeof useReportExport>;
  disableExport: boolean;
}

export function ReportActions({
  reportSettings,
  isFilterOpen,
  onToggleFilter,
  onRecalculate,
  exportActions: { isPending, exportReport, fetchPdf },
  disableExport,
}: ReportActionsProps) {
  const [isPrinting, setIsPrinting] = useState(false);

  return (
    <NavbarGroup>
      <Button
        className="button--gray-highlight"
        minimal
        icon={<ArrowsCwIcon />}
        text={<T id="recalc_report" />}
        onClick={onRecalculate}
      />
      <NavbarDivider />
      <Button
        className="button--table-views"
        minimal
        icon={<GearIcon />}
        text={<T id={isFilterOpen ? 'hide_customizer' : 'customize_report'} />}
        active={isFilterOpen}
        aria-expanded={isFilterOpen}
        onClick={onToggleFilter}
      />
      <NavbarDivider />
      <Button
        minimal
        disabled={disableExport}
        icon={<PrinterIcon />}
        text={<T id="print" />}
        onClick={() => setIsPrinting(true)}
      />
      <Popover
        minimal
        placement="bottom-start"
        disabled={disableExport || isPending}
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
          disabled={disableExport}
          loading={isPending}
          icon={<FileArrowOutIcon />}
          text={<T id="export" />}
        />
      </Popover>
      {reportSettings && <CustomReportActions settings={reportSettings} />}
      {isPrinting && (
        <ReportPdfDialog
          fetchPdf={fetchPdf}
          onClose={() => setIsPrinting(false)}
        />
      )}
    </NavbarGroup>
  );
}

function ReportPdfDialog({
  fetchPdf,
  onClose,
}: {
  fetchPdf: ReportActionsProps['exportActions']['fetchPdf'];
  onClose: () => void;
}) {
  const { pdfUrl, filename, isLoaded, isError } = usePdfDocument(fetchPdf);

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
