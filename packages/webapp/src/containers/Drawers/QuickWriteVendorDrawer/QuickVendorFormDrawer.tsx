import * as FF from 'fp-ts/function';
import type { WithDashboardActionsProps } from '@/containers/Dashboard/withDashboardActions';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import type { VendorFormValues } from '@/containers/Vendors/VendorForm/utils';
import type { Vendor } from '@bigcapital/sdk-ts';
import type { FormikHelpers } from 'formik';
import { DrawerLoading } from '@/components';
import { DRAWERS } from '@/constants/drawers';
import { withDashboardActions } from '@/containers/Dashboard/withDashboardActions';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { VendorFormFormik } from '@/containers/Vendors/VendorForm/VendorFormFormik';
import {
  VendorFormProvider,
  useVendorFormContext,
} from '@/containers/Vendors/VendorForm/VendorFormProvider';
import { useAddAutofillRef } from '@/hooks/state/autofill';

type VendorFormSubmitPayload = { noRedirect?: boolean };

interface QuickVendorFormDrawerProps
  extends WithDrawerActionsProps,
    WithDashboardActionsProps {
  displayName?: string;
  vendorId?: number;
  autofillRef?: number;
  // Latent bug preserved: action is not actually injected by
  // WithDashboardActionsProps — runtime ReferenceError if invoked.
  addQuickActionEvent?: (event: unknown, payload: unknown) => void;
}

/**
 * Drawer vendor form loading wrapper.
 */
function DrawerVendorFormLoading({ children }: { children: React.ReactNode }) {
  const { isFormLoading } = useVendorFormContext();

  return <DrawerLoading loading={isFormLoading}>{children}</DrawerLoading>;
}

/**
 * Quick vendor form of the drawer.
 */
function QuickVendorFormDrawerInner({
  displayName,
  closeDrawer,
  vendorId,
  autofillRef,
}: QuickVendorFormDrawerProps) {
  const addAutofillRef = useAddAutofillRef();

  /**
   * Autofills the originating select with the created ID or the existing vendor ID on edit.
   */
  const handleSubmitSuccess = (
    values: VendorFormValues,
    _form: FormikHelpers<VendorFormValues>,
    submitPayload: VendorFormSubmitPayload,
    createdVendor?: Vendor,
  ) => {
    if (!submitPayload.noRedirect) {
      closeDrawer(DRAWERS.QUICK_WRITE_VENDOR);
    }
    const savedId = createdVendor?.id ?? vendorId;
    if (autofillRef && savedId != null) {
      addAutofillRef(autofillRef, {
        id: savedId,
        displayName: createdVendor?.displayName ?? values.displayName,
        currencyCode: createdVendor?.currencyCode ?? values.currencyCode,
      });
    }
  };
  // Handle the form cancel action.
  const handleCancelForm = () => {
    closeDrawer(DRAWERS.QUICK_WRITE_VENDOR);
  };

  return (
    <VendorFormProvider vendorId={vendorId}>
      <DrawerVendorFormLoading>
        <VendorFormFormik
          initialValues={{ firstName: displayName }}
          onSubmitSuccess={handleSubmitSuccess}
          onCancel={handleCancelForm}
        />
      </DrawerVendorFormLoading>
    </VendorFormProvider>
  );
}

export const QuickVendorFormDrawer = FF.pipe(
  QuickVendorFormDrawerInner,
  withDashboardActions,
  withDrawerActions,
);
