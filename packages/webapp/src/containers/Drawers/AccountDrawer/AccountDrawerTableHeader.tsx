import { SegmentedControl } from '@blueprintjs/core';
import React from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { useAccountDrawerTableOptionsContext } from './AccountDrawerTableOptionsProvider';

/** Shows the currency switch and any feedback from loading more transactions. */
export function AccountDrawerTableHeader({
  children,
}: React.PropsWithChildren) {
  const { currencyType, setBCYCurrencyType, setFYCCurrencyType } =
    useAccountDrawerTableOptionsContext();

  /** Applies the selected currency to the transaction table. */
  const handleCurrencyChange = (value: string) => {
    if (value === 'FCY') {
      setFYCCurrencyType();
    } else if (value === 'BCY') {
      setBCYCurrencyType();
    }
  };

  return (
    <TableHeaderRoot>
      <SegmentedControl
        size="small"
        aria-label={intl.get('currency')}
        value={currencyType}
        onValueChange={handleCurrencyChange}
        options={[
          { label: 'FCY', value: 'FCY' },
          { label: 'BCY', value: 'BCY' },
        ]}
      />
      {children}
    </TableHeaderRoot>
  );
}

const TableHeaderRoot = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
`;
