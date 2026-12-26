// @ts-nocheck
import { MenuItem } from '@blueprintjs/core';
import React, { useCallback } from 'react';
import { FormattedMessage as T } from '../FormattedMessage';
import { ListSelect } from '../Select/ListSelect';

/** Displays the invoice selected by the payment table using its original ID. */
export function PaymentReceiveListField({
  invoices,
  selectedInvoiceId,
  onInvoiceSelected,
  defaultSelectText = <T id={'select_invoice'} />,
}) {
  /** Renders the invoice option with Blueprint's selection handler. */
  const handleInvoiceRenderer = useCallback(
    (item, { handleClick }) => (
      <MenuItem
        key={item.id}
        id={item.id}
        name={item.name}
        text={item.name}
        onClick={handleClick}
      />
    ),
    [],
  );

  return (
    <ListSelect
      items={invoices ?? []}
      noResults={<MenuItem disabled={true} text={<T id={'no_results'} />} />}
      itemRenderer={handleInvoiceRenderer}
      popoverProps={{ minimal: true }}
      onItemSelect={onInvoiceSelected}
      selectedItem={selectedInvoiceId}
      selectedItemProp={'id'}
      textProp={'name'}
      defaultText={defaultSelectText}
    />
  );
}
