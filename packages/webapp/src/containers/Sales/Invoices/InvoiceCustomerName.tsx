import { Tag } from '@blueprintjs/core';
import styled from 'styled-components';
import type { ReactNode } from 'react';
import { WooCommerceLogo } from '@/icons/WooCommerceLogo';

interface InvoiceCustomerNameProps {
  provider?: string;
  children: ReactNode;
}

/** Adds the source badge beside the customer only on invoices posted by a sales channel. */
export function InvoiceCustomerName({
  provider,
  children,
}: InvoiceCustomerNameProps) {
  if (provider !== 'woocommerce' && provider !== 'shopify')
    return <>{children}</>;

  return (
    <NameWithLogo>
      {children}
      {provider === 'shopify' ? (
        <Tag minimal intent="success">
          Shopify
        </Tag>
      ) : (
        <WooCommerceLogo width={36} height={10} />
      )}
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
