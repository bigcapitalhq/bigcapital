import { Intent } from '@blueprintjs/core';
import { css } from '@emotion/css';
import { Form, Formik } from 'formik';
import intl from 'react-intl-universal';
import { useInvoiceSendMailBoot } from './InvoiceSendMailContentBoot';
import { InvoiceSendMailFormSchema } from './InvoiceSendMailForm.schema';
import type { InvoiceSendMailFormValues } from './_types';
import { AppToaster } from '@/components';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { useSendSaleInvoiceMail } from '@/hooks/query';
import { useDrawerActions } from '@/hooks/state';
import { transformToForm } from '@/utils';

const initialValues: InvoiceSendMailFormValues = {
  subject: '',
  message: '',
  from: [],
  to: [],
  cc: [],
  bcc: [],
  attachInvoice: true,
};

interface InvoiceSendMailFormProps {
  children: React.ReactNode;
}

/** Prefills the invoice email and keeps the draft editable if submission fails. */
export function InvoiceSendMailForm({ children }: InvoiceSendMailFormProps) {
  const { mutateAsync: sendInvoiceMail } = useSendSaleInvoiceMail();
  const { invoiceId, invoiceMailState } = useInvoiceSendMailBoot();

  const { name } = useDrawerContext();
  const { closeDrawer } = useDrawerActions();

  const _initialValues: InvoiceSendMailFormValues = {
    ...initialValues,
    ...transformToForm(invoiceMailState, initialValues),
  };
  /** Closes the drawer when the server accepts the email for delivery. */
  const handleSubmit = async (values: InvoiceSendMailFormValues) => {
    try {
      await sendInvoiceMail({ id: invoiceId, values });
    } catch {
      AppToaster.show({
        message: intl.get('invoice.mail.queue_failed'),
        intent: Intent.DANGER,
      });
      return;
    }
    AppToaster.show({
      message: intl.get('invoice.mail.queued'),
      intent: Intent.SUCCESS,
    });
    closeDrawer(name);
  };

  return (
    <Formik
      initialValues={_initialValues}
      validationSchema={InvoiceSendMailFormSchema}
      onSubmit={handleSubmit}
    >
      <Form
        className={css`
          flex: 1;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        `}
      >
        {children}
      </Form>
    </Formik>
  );
}
