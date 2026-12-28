import { useFormikContext } from 'formik';
import React, { createContext, useContext, useEffect } from 'react';
import { usePaymentMadeFormContext } from './PaymentMadeFormProvider';
import { transformToNewPageEntries, type PaymentMadeFormValues } from './utils';
import type { BillPaymentNewPageEntriesResponse } from '@bigcapital/sdk-ts';
import { usePaymentMadeNewPageEntries } from '@/hooks/query';
import { isIdAssigned, UNASSIGNED_ID } from '@/utils';

interface PaymentMadeInnerContextValue {
  newPageEntries: BillPaymentNewPageEntriesResponse | undefined;
  isNewEntriesLoading: boolean;
  isNewEntriesFetching: boolean;
}

const PaymentMadeInnerContext = createContext<
  PaymentMadeInnerContextValue | undefined
>(undefined);

/**
 * Payment made inner form provider.
 */
function PaymentMadeInnerProvider({
  ...props
}: {
  children?: React.ReactNode;
}) {
  // Payment made form context.
  const { isNewMode } = usePaymentMadeFormContext();

  // Formik context.
  const {
    values: { vendorId: selectedVendorId },
    setFieldValue,
  } = useFormikContext<PaymentMadeFormValues>();

  // Disable `usePaymentMadeNewPageEntries` until a vendor is selected for a new payment.
  const vendorId = Number(selectedVendorId) || UNASSIGNED_ID;
  const isEnabled = isNewMode && isIdAssigned(vendorId);
  const {
    data: newPageEntries,
    isLoading: isNewEntriesLoading,
    isFetching: isNewEntriesFetching,
  } = usePaymentMadeNewPageEntries(vendorId, { enabled: isEnabled });

  /** Replace rows only when the selected vendor or its payable bills change. */
  useEffect(() => {
    if (!isNewMode) return;

    const entries =
      isEnabled && newPageEntries
        ? transformToNewPageEntries(newPageEntries)
        : [];
    setFieldValue('entries', entries);
  }, [vendorId, newPageEntries, isEnabled, isNewMode, setFieldValue]);

  const provider: PaymentMadeInnerContextValue = {
    newPageEntries,
    isNewEntriesLoading,
    isNewEntriesFetching,
  };

  return <PaymentMadeInnerContext.Provider value={provider} {...props} />;
}

const usePaymentMadeInnerContext = (): PaymentMadeInnerContextValue => {
  const ctx = useContext(PaymentMadeInnerContext);
  if (!ctx) {
    throw new Error(
      'usePaymentMadeInnerContext must be used within a PaymentMadeInnerProvider',
    );
  }
  return ctx;
};

export { PaymentMadeInnerProvider, usePaymentMadeInnerContext };
