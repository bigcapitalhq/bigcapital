import React, { createContext, useContext } from 'react';
import type { PaymentReceiveMailStateResponse } from '@bigcapital/sdk-ts';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { ContentLoading } from '@/components/Loading';
import { usePaymentReceivedMailState } from '@/hooks/query';

interface PaymentReceivedSendMailBootValues {
  paymentReceivedId: number;

  paymentReceivedMailState: PaymentReceiveMailStateResponse | undefined;
  isPaymentReceivedStateLoading: boolean;
}
interface InvoiceSendMailBootProps {
  children: React.ReactNode;
}

const PaymentReceivedSendMailBootContext =
  createContext<PaymentReceivedSendMailBootValues>(
    {} as PaymentReceivedSendMailBootValues,
  );

export const PaymentReceivedSendMailBoot = ({
  children,
}: InvoiceSendMailBootProps) => {
  const {
    payload: { paymentReceivedId },
  } = useDrawerContext();

  const {
    data: paymentReceivedMailState,
    isLoading: isPaymentReceivedStateLoading,
  } = usePaymentReceivedMailState(paymentReceivedId);

  const isLoading = isPaymentReceivedStateLoading;

  if (isLoading) {
    return <ContentLoading />;
  }
  const value = {
    paymentReceivedId,

    // # mail options
    isPaymentReceivedStateLoading,
    paymentReceivedMailState,
  };

  return (
    <PaymentReceivedSendMailBootContext.Provider value={value}>
      {children}
    </PaymentReceivedSendMailBootContext.Provider>
  );
};
PaymentReceivedSendMailBoot.displayName = 'PaymentReceivedSendMailBoot';

export const usePaymentReceivedSendMailBoot = () => {
  return useContext<PaymentReceivedSendMailBootValues>(
    PaymentReceivedSendMailBootContext,
  );
};
