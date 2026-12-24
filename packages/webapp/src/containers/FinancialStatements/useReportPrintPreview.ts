import {
  useInteractionView,
  useTrackInteraction,
} from '@/hooks/useTrackInteraction';

/** Count the loaded print preview once and return a handler for its separate PDF download. */
export function useReportPrintPreview(pdfUrl: string) {
  const track = useTrackInteraction();
  useInteractionView('Report printed', !!pdfUrl);

  /** Only a loaded report can be downloaded from the preview dialog. */
  return () => {
    if (pdfUrl) track('Report exported', { format: 'pdf' });
  };
}
