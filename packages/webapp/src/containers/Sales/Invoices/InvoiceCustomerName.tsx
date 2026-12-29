import styled from 'styled-components';
import type { ReactNode } from 'react';
import { WooCommerceLogo } from '@/icons/WooCommerceLogo';

interface InvoiceCustomerNameProps {
  provider?: string;
  children: ReactNode;
}

/**
 * Keeps the Woo wordmark beside the customer only on invoices posted by WooCommerce.
 */
export function InvoiceCustomerName({
  provider,
  children,
}: InvoiceCustomerNameProps) {
  if (provider !== 'woocommerce') return <>{children}</>;

  return (
    <NameWithLogo>
      {children}
      <WooCommerceLogo width={36} height={10} />
    </NameWithLogo>
  );
}

const NameWithLogo = styled.span`
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  max-width: 100%;
  gap: 6px;

  > svg {
    flex: none;
    color: var(--color-gray1);
  }
`;
