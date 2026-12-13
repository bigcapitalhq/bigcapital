import { useMutation } from '@tanstack/react-query';
import { downloadFile } from '../../useDownloadFile';
import { useApiFetcher } from '../../useRequest';
import type { ApiFetcher } from '@bigcapital/sdk-ts';
import { useAppIntlContext } from '@/components/AppIntlProvider';
import { AppToaster } from '@/components/AppToaster';

interface ReportExports<Query> {
  filename: string;
  errorMessage: string;
  csv: (fetcher: ApiFetcher, query: Query) => Promise<string>;
  xlsx: (fetcher: ApiFetcher, query: Query) => Promise<Blob>;
  pdf: (fetcher: ApiFetcher, query: Query) => Promise<Blob>;
}

export function useReportExport<Query>(
  query: Query,
  report: ReportExports<Query>,
) {
  const { currentLocale: locale } = useAppIntlContext();
  const fetcher = useApiFetcher({ locale });
  const { mutate, isPending } = useMutation({
    mutationFn: async (format: 'csv' | 'xlsx') => {
      const filename = `${report.filename}.${format}`;
      if (format === 'csv') {
        const csv = await report.csv(fetcher, query);
        downloadFile(csv, filename, 'text/csv;charset=utf-8', '\uFEFF');
      } else {
        const xlsx = await report.xlsx(fetcher, query);
        downloadFile(xlsx, filename, xlsx.type);
      }
    },
    onError: () => {
      AppToaster.show({ intent: 'danger', message: report.errorMessage });
    },
  });

  return {
    exportReport: mutate,
    isPending,
    fetchPdf: async () => ({
      blob: await report.pdf(fetcher, query),
      filename: `${report.filename}.pdf`,
    }),
  };
}
