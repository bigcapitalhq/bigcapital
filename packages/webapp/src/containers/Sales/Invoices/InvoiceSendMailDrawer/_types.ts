import type { SendMailViewFormValues } from '../../Estimates/SendMailViewDrawer/_types';

export interface InvoiceSendMailFormValues extends SendMailViewFormValues {
  attachInvoice: boolean;
}
