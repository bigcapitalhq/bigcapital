import { type SaleEstimateMailStateResponse } from '@bigcapital/sdk-ts';
import React, { createContext, useContext } from 'react';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { ContentLoading } from '@/components/Loading';
import { useSaleEstimateMailState } from '@/hooks/query';

interface EstimateSendMailBootValues {
  estimateId: number;

  estimateMailState: SaleEstimateMailStateResponse | undefined;
  isEstimateMailState: boolean;
}
interface EstimateSendMailBootProps {
  children: React.ReactNode;
}

const EstimateSendMailContentBootContext =
  createContext<EstimateSendMailBootValues>({} as EstimateSendMailBootValues);

export const EstimateSendMailBoot = ({
  children,
}: EstimateSendMailBootProps) => {
  const {
    payload: { estimateId },
  } = useDrawerContext();

  // Estimate mail options.
  const { data: estimateMailState, isLoading: isEstimateMailState } =
    useSaleEstimateMailState(estimateId);

  const isLoading = isEstimateMailState;

  if (isLoading) {
    return <ContentLoading />;
  }
  const value = {
    estimateId,

    // # Estimate mail options
    isEstimateMailState,
    estimateMailState,
  };

  return (
    <EstimateSendMailContentBootContext.Provider value={value}>
      {children}
    </EstimateSendMailContentBootContext.Provider>
  );
};
EstimateSendMailBoot.displayName = 'EstimateSendMailBoot';

export const useEstimateSendMailBoot = () => {
  return useContext<EstimateSendMailBootValues>(
    EstimateSendMailContentBootContext,
  );
};
