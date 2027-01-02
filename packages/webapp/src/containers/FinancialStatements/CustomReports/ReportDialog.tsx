import {
  Button,
  Callout,
  Dialog,
  DialogBody,
  DialogFooter,
} from '@blueprintjs/core';
import { Form, Formik } from 'formik';
import intl from 'react-intl-universal';
import { useChangeReport } from './useCustomReports';
import type { NewReport, SavedReport } from './configuration';
import {
  FFormGroup,
  FHTMLSelect,
  FInputGroup,
  FTextArea,
} from '@/components/Forms';

interface Props {
  source: Pick<NewReport, 'reportType' | 'configuration'>;
  existing?: SavedReport;
  duplicate?: SavedReport;
  onClose: () => void;
  onSaved?: (report: SavedReport) => void;
}

/** Save applied settings, copy a report privately or edit its metadata. */
export function ReportDialog({
  source,
  existing,
  duplicate,
  onClose,
  onSaved,
}: Props) {
  const change = useChangeReport();
  const initialValues: Pick<NewReport, 'name' | 'description' | 'visibility'> =
    {
      name:
        existing?.name ??
        (duplicate
          ? intl.get('customReport.copy', { name: duplicate.name })
          : ''),
      description: existing?.description ?? duplicate?.description ?? '',
      visibility: existing?.visibility ?? 'private',
    };
  /** Keep metadata edits independent from changes to the saved filters. */
  async function submit(values: typeof initialValues) {
    try {
      const report = await change.mutateAsync(
        existing
          ? { id: existing.id, update: values }
          : {
              create: {
                reportType: source.reportType,
                configuration: source.configuration,
                ...values,
              },
            },
      );
      if (report) onSaved?.(report);
      onClose();
    } catch {
      // The mutation error is shown in the dialog so the user can retry.
    }
  }
  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={intl.get(
        existing
          ? 'customReport.edit'
          : duplicate
            ? 'duplicate'
            : 'customReport.save',
      )}
    >
      <Formik initialValues={initialValues} onSubmit={submit}>
        {/** Disable submission for blank names and pending writes. */}
        {({ values, isSubmitting }) => (
          <Form>
            <DialogBody>
              <FFormGroup name="name" label={intl.get('name')}>
                <FInputGroup name="name" autoFocus required maxLength={255} />
              </FFormGroup>
              <FFormGroup name="description" label={intl.get('description')}>
                <FTextArea name="description" fill rows={3} maxLength={2000} />
              </FFormGroup>
              <FFormGroup
                name="visibility"
                label={intl.get('customReport.visibility')}
              >
                <FHTMLSelect
                  fill
                  name="visibility"
                  options={(existing && !existing.isOwner
                    ? ['organization']
                    : ['private', 'organization']
                  ).map(
                    /** Translate visibility labels while retaining stable API values. */
                    (value) => ({
                      value,
                      label: intl.get('customReport.' + value),
                    }),
                  )}
                />
              </FFormGroup>
              {change.isError && (
                <Callout intent="danger">
                  {intl.get('customReport.error')}
                </Callout>
              )}
            </DialogBody>
            <DialogFooter
              actions={
                <>
                  <Button onClick={onClose} text={intl.get('cancel')} />
                  <Button
                    type="submit"
                    intent="primary"
                    text={intl.get('save')}
                    loading={isSubmitting}
                    disabled={!values.name.trim()}
                  />
                </>
              }
            />
          </Form>
        )}
      </Formik>
    </Dialog>
  );
}
