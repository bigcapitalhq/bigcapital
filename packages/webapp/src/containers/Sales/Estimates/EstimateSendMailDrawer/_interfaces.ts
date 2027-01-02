import type { SendMailViewFormValues } from '../SendMailViewDrawer/_types';
import type { SaleEstimateMailStateResponse } from '@bigcapital/sdk-ts';

export type EstimateSendMailFormValues = SendMailViewFormValues &
  Required<Pick<SaleEstimateMailStateResponse, 'attachEstimate'>>;
