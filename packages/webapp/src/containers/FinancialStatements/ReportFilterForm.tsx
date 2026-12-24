import { Formik, type FormikConfig, type FormikValues } from 'formik';
import { useTrackInteraction } from '@/hooks/useTrackInteraction';

const comparisonOptions = [
  'previousYear',
  'previousPeriod',
  'percentageOfColumn',
  'percentageOfRow',
  'percentageColumn',
  'percentageRow',
  'percentageIncome',
  'percentageExpense',
];

/** Measure validated filter submissions without sending form fields or counting background recalculations. */
export function ReportFilterForm<Values extends FormikValues>({
  onSubmit,
  ...props
}: FormikConfig<Values>) {
  const track = useTrackInteraction();

  /** Capture the action only after the report accepts the validated form. */
  const submit: FormikConfig<Values>['onSubmit'] = (values, helpers) => {
    const result = onSubmit(values, helpers);
    /** Count newly selected comparisons once, even if several options were turned on at once. */
    const applied = () => {
      track('Report filters applied');
      if (
        comparisonOptions.some(
          /** Ignore persisted comparisons while other filters change. */
          (key) => values[key] === true && props.initialValues[key] !== true,
        )
      ) {
        track('Report comparison enabled');
      }
    };
    if (result) return result.then(applied);
    applied();
  };

  return <Formik<Values> {...props} onSubmit={submit} />;
}
