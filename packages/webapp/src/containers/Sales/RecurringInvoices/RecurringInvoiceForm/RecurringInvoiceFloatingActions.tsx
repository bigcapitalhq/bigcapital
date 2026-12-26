import { Button, Intent } from '@blueprintjs/core';
import { FileIcon, FloppyDiskIcon } from '@blueprintjs/icons/next';
import { useFormikContext } from 'formik';
import React, { useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory, useLocation } from 'react-router-dom';
import { useRecurringInvoiceFormContext } from './RecurringInvoiceFormProvider';
import { RecurringInvoiceGeneratedInvoicesDialog } from './RecurringInvoiceGeneratedInvoicesDialog';
import { Group } from '@/components';
import { PageForm } from '@/components/PageForm';

/**
 * Recurring invoice floating actions bar.
 */
export function RecurringInvoiceFloatingActions() {
  const history = useHistory();
  const location = useLocation<{ openGeneratedInvoices?: boolean }>();
  const { isSubmitting, isValid, dirty } = useFormikContext();
  const { isNewMode } = useRecurringInvoiceFormContext();
  const [isGeneratedInvoicesOpen, setGeneratedInvoicesOpen] = useState(
    !!location.state?.openGeneratedInvoices,
  );

  return (
    <>
      <PageForm.FooterActions spacing={10} position={'apart'}>
        <Group spacing={10}>
          <Button
            intent={Intent.PRIMARY}
            type="submit"
            loading={isSubmitting}
            disabled={!isValid || (!dirty && !isNewMode)}
            icon={<FloppyDiskIcon />}
          >
            {isNewMode ? intl.get('create') : intl.get('save')}
          </Button>
          <Button
            onClick={() => history.push('/recurring-invoices')}
            disabled={isSubmitting}
          >
            {intl.get('cancel')}
          </Button>
        </Group>

        <Group spacing={10}>
          {!isNewMode && (
            <Button
              minimal
              icon={<FileIcon />}
              onClick={() => setGeneratedInvoicesOpen(true)}
              disabled={isSubmitting}
            >
              {intl.get('recurring_invoice.generated_invoices')}
            </Button>
          )}
        </Group>
      </PageForm.FooterActions>

      <RecurringInvoiceGeneratedInvoicesDialog
        isOpen={isGeneratedInvoicesOpen}
        onClose={() => setGeneratedInvoicesOpen(false)}
      />
    </>
  );
}
