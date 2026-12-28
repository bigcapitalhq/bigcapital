import { useFormikContext } from 'formik';
import React, { createContext, useContext, useEffect } from 'react';
import { usePaymentReceiveFormContext } from './PaymentReceiveFormProvider';
import {
  transformInvoicesNewPageEntries,
  type PaymentReceiveFormValues,
} from './utils';
import type { ReceivableSaleInvoicesResponse } from '@bigcapital/sdk-ts';
import { useDueInvoices } from '@/hooks/query';
import { randomNumber } from '@/utils';

// Keep the disabled query key stable and separate from real customer IDs.
const PLACEHOLDER_CUSTOMER_ID = randomNumber(Number.MIN_SAFE_INTEGER, -1);

interface PaymentReceiveInnerContextValue {
  dueInvoices: ReceivableSaleInvoicesResponse | undefined;
  isDueInvoicesLoading: boolean;
  isDueInvoicesFetching: boolean;
}

const PaymentReceiveInnerContext = createContext<
  PaymentReceiveInnerContextValue | undefined
>(undefined);

/**
 * Payment receive inner form provider.
 */
function PaymentReceiveInnerProvider({
  ...props
}: {
  children?: React.ReactNode;
}) {
  const { isNewMode } = usePaymentReceiveFormContext();

  const {
    values: { customerId: selectedCustomerId },
    setFieldValue,
  } = useFormikContext<PaymentReceiveFormValues>();

  // Disable `useDueInvoices` until a customer is selected for a new payment.
  const customerId = Number(selectedCustomerId) || PLACEHOLDER_CUSTOMER_ID;
  const isEnabled =
    isNewMode && Number.isSafeInteger(customerId) && customerId > 0;
  const {
    data: dueInvoices,
    isLoading: isDueInvoicesLoading,
    isFetching: isDueInvoicesFetching,
  } = useDueInvoices(customerId, { enabled: isEnabled });

  /** Replace rows when the customer or invoice data changes, preserving edits during refetches. */
  useEffect(() => {
    if (!isNewMode) return;

    const entries =
      isEnabled && dueInvoices
        ? transformInvoicesNewPageEntries(dueInvoices)
        : [];
    setFieldValue('entries', entries);
  }, [customerId, dueInvoices, isEnabled, isNewMode, setFieldValue]);

  const provider: PaymentReceiveInnerContextValue = {
    dueInvoices,
    isDueInvoicesLoading,
    isDueInvoicesFetching,
  };

  return <PaymentReceiveInnerContext.Provider value={provider} {...props} />;
}

const usePaymentReceiveInnerContext = (): PaymentReceiveInnerContextValue => {
  const ctx = useContext(PaymentReceiveInnerContext);
  if (!ctx) {
    throw new Error(
      'usePaymentReceiveInnerContext must be used within a PaymentReceiveInnerProvider',
    );
  }
  return ctx;
};

export { PaymentReceiveInnerProvider, usePaymentReceiveInnerContext };
