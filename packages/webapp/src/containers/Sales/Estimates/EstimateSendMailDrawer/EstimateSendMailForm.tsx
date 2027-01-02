import { Intent } from '@blueprintjs/core';
import { css } from '@emotion/css';
import { Form, Formik } from 'formik';
import intl from 'react-intl-universal';
import { EstimateSendMailSchema } from './EstimateSendMail.schema';
import { useEstimateSendMailBoot } from './EstimateSendMailBoot';
import type { EstimateSendMailFormValues } from './_interfaces';
import { AppToaster } from '@/components';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { useSendSaleEstimateMail } from '@/hooks/query';
import { useDrawerActions } from '@/hooks/state';
import { transformToForm } from '@/utils';

const initialValues: EstimateSendMailFormValues = {
  subject: '',
  message: '',
  from: [],
  to: [],
  cc: [],
  bcc: [],
  attachEstimate: true,
};

interface EstimateSendMailFormProps {
  children: React.ReactNode;
}

/** Prefills the estimate email and preserves edits if queuing fails. */
export function EstimateSendMailForm({ children }: EstimateSendMailFormProps) {
  const { mutateAsync: sendEstimateMail } = useSendSaleEstimateMail();
  const { estimateId, estimateMailState } = useEstimateSendMailBoot();

  const { name } = useDrawerContext();
  const { closeDrawer } = useDrawerActions();

  const _initialValues: EstimateSendMailFormValues = {
    ...initialValues,
    ...transformToForm(estimateMailState, initialValues),
  };
  /** Closes the drawer once the server accepts the email for delivery. */
  const handleSubmit = async (values: EstimateSendMailFormValues) => {
    try {
      await sendEstimateMail([estimateId, values]);
    } catch {
      AppToaster.show({
        message: intl.get('estimate.mail.queue_failed'),
        intent: Intent.DANGER,
      });
      return;
    }
    AppToaster.show({
      message: intl.get('estimate.mail.queued'),
      intent: Intent.SUCCESS,
    });
    closeDrawer(name);
  };

  return (
    <Formik
      initialValues={_initialValues}
      validationSchema={EstimateSendMailSchema}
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
