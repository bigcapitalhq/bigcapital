import { Formik, type FormikHelpers, type FormikValues } from 'formik';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReportFilterForm } from '../ReportFilterForm';
import { useReportPrintPreview } from '../useReportPrintPreview';
import {
  useInteractionView,
  useTrackInteraction,
} from '@/hooks/useTrackInteraction';

jest.mock(
  'formik',
  /** Expose the callback that Formik invokes only after validation succeeds. */
  () => ({ Formik: jest.fn().mockReturnValue(null) }),
);
jest.mock(
  '@/hooks/useTrackInteraction',
  /** Keep telemetry and the dashboard store out of component tests. */
  () => ({ useInteractionView: jest.fn(), useTrackInteraction: jest.fn() }),
);

const track = jest.fn();

/** Start each report in a new tracking session. */
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useTrackInteraction).mockReturnValue(track);
});

/** Retrieve the validated submit handler without starting a browser or loading a report. */
function renderFilter(initialValues: FormikValues, onSubmit = jest.fn()) {
  renderToStaticMarkup(
    <ReportFilterForm initialValues={initialValues} onSubmit={onSubmit} />,
  );
  const [{ onSubmit: submit }] = jest.mocked(Formik).mock.calls[0];
  return { submit };
}

/** Count new comparisons once and never expose the entered report filters. */
it('separates newly enabled comparisons from ordinary filter submissions', () => {
  const { submit } = renderFilter({ previousPeriod: true });
  const helpers = {} as FormikHelpers<FormikValues>;
  expect(track).not.toHaveBeenCalled();
  submit({ previousPeriod: true, search: 'private' }, helpers);
  submit(
    { previousPeriod: true, previousYear: true, percentageColumn: true },
    helpers,
  );
  expect(track.mock.calls).toEqual([
    ['Report filters applied'],
    ['Report filters applied'],
    ['Report comparison enabled'],
  ]);
});

/** Report handlers must complete successfully before emitting telemetry. */
it('keeps rejected forms out of the filter counts', async () => {
  const error = new Error('rejected');
  const { submit } = renderFilter({}, jest.fn().mockRejectedValue(error));
  await expect(submit({}, {} as FormikHelpers<FormikValues>)).rejects.toBe(
    error,
  );
  expect(track).not.toHaveBeenCalled();
});

/** Printing and downloading require a loaded blob and never send its URL. */
it('keeps print previews and explicit PDF downloads separate', () => {
  let download: () => void;
  /** Mount the report hook with a controlled loading state. */
  function Preview({ url }: { url: string }) {
    download = useReportPrintPreview(url);
    return null;
  }
  renderToStaticMarkup(<Preview url="" />);
  download!();
  expect(track).not.toHaveBeenCalled();
  renderToStaticMarkup(<Preview url="blob:private" />);
  expect(jest.mocked(useInteractionView).mock.calls).toEqual([
    ['Report printed', false],
    ['Report printed', true],
  ]);
  expect(track).not.toHaveBeenCalled();
  download!();
  expect(track.mock.calls).toEqual([['Report exported', { format: 'pdf' }]]);
});
