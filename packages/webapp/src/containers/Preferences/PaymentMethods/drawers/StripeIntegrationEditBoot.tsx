import React, { createContext, useContext } from 'react';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { ContentLoading } from '@/components/Loading';
import { useAccounts } from '@/hooks/query';
import { useGetPaymentMethod } from '@/hooks/query/payment-services';

interface StripeIntegrationEditContextType {
  accounts: any;
  isAccountsLoading: boolean;

  paymentMethod: any;
  isPaymentMethodLoading: boolean;
}

const StripeIntegrationEditContext =
  createContext<StripeIntegrationEditContextType>(
    {} as StripeIntegrationEditContextType,
  );

export const useStripeIntegrationEditBoot = () => {
  const context = useContext<StripeIntegrationEditContextType>(
    StripeIntegrationEditContext,
  );
  if (!context) {
    throw new Error(
      'useStripeIntegrationEditContext must be used within a StripeIntegrationEditProvider',
    );
  }
  return context;
};

interface StripeIntegrationEditBootProps {
  children: React.ReactNode;
}

export const StripeIntegrationEditBoot: React.FC<
  StripeIntegrationEditBootProps
> = ({ children }) => {
  const {
    payload: { stripePaymentMethodId },
  } = useDrawerContext();

  const { data: accounts, isLoading: isAccountsLoading } = useAccounts({}, {});
  const { data: paymentMethod, isLoading: isPaymentMethodLoading } =
    useGetPaymentMethod(stripePaymentMethodId, {
      enabled: !!stripePaymentMethodId,
    });

  const value = {
    // Accounts.
    accounts,
    isAccountsLoading,

    // Payment methods.
    paymentMethod,
    isPaymentMethodLoading,
  };
  const isLoading = isAccountsLoading || isPaymentMethodLoading;

  if (isLoading) {
    return <ContentLoading />;
  }
  return (
    <StripeIntegrationEditContext.Provider value={value}>
      {children}
    </StripeIntegrationEditContext.Provider>
  );
};
