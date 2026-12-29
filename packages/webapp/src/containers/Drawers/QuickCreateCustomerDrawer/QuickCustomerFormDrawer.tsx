import * as FF from 'fp-ts/function';
import type { CustomerFormValues } from '@/containers/Customers/CustomerForm/utils';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import type { Customer } from '@bigcapital/sdk-ts';
import type { FormikHelpers } from 'formik';
import { DrawerLoading } from '@/components';
import { DRAWERS } from '@/constants/drawers';
import { CustomerFormFormik } from '@/containers/Customers/CustomerForm/CustomerFormFormik';
import {
  CustomerFormProvider,
  useCustomerFormContext,
} from '@/containers/Customers/CustomerForm/CustomerFormProvider';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useAddAutofillRef } from '@/hooks/state/autofill';

type CustomerFormSubmitPayload = { noRedirect?: boolean };

interface QuickCustomerFormDrawerProps extends WithDrawerActionsProps {
  displayName?: string;
  autofillRef?: number;
  customerId?: number;
}

/**
 * Drawer customer form loading wrapper.
 */
function DrawerCustomerFormLoading({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isFormLoading } = useCustomerFormContext();

  return <DrawerLoading loading={isFormLoading}>{children}</DrawerLoading>;
}

/**
 * Quick customer form of the drawer.
 */
function QuickCustomerFormDrawerInner({
  displayName,
  autofillRef,
  closeDrawer,
  customerId,
}: QuickCustomerFormDrawerProps) {
  const addAutofillRef = useAddAutofillRef();

  /**
   * Autofills the originating select with the created ID or the existing customer ID on edit.
   */
  const handleSubmitSuccess = (
    values: CustomerFormValues,
    _formArgs: FormikHelpers<CustomerFormValues>,
    _submitPayload: CustomerFormSubmitPayload,
    createdCustomer?: Customer,
  ) => {
    const savedId = createdCustomer?.id ?? customerId;
    if (autofillRef && savedId != null) {
      addAutofillRef(autofillRef, {
        id: savedId,
        displayName: createdCustomer?.displayName ?? values.displayName,
        currencyCode: createdCustomer?.currencyCode ?? values.currencyCode,
      });
    }
    closeDrawer(DRAWERS.QUICK_CREATE_CUSTOMER);
  };
  // Handle the form cancel action.
  const handleCancelForm = () => {
    closeDrawer(DRAWERS.QUICK_CREATE_CUSTOMER);
  };

  return (
    <CustomerFormProvider customerId={customerId}>
      <DrawerCustomerFormLoading>
        <CustomerFormFormik
          initialValues={{ firstName: displayName }}
          onSubmitSuccess={handleSubmitSuccess}
          onCancel={handleCancelForm}
        />
      </DrawerCustomerFormLoading>
    </CustomerFormProvider>
  );
}

export const QuickCustomerFormDrawer = FF.pipe(
  QuickCustomerFormDrawerInner,
  withDrawerActions,
);
