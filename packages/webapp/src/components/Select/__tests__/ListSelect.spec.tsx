import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PaymentReceiveListField } from '../../PaymentReceive/PaymentReceiveListField';
import { ListSelect } from '../ListSelect';

const invoices = [
  { id: '1', name: 'First invoice', code: 0 },
  { id: '2', name: 'Second invoice', code: 1 },
];

describe('PaymentReceiveListField', () => {
  it('displays the invoice selected by its numeric table ID', () => {
    const view = renderToStaticMarkup(
      <PaymentReceiveListField
        invoices={[{ id: 0, name: 'Paid invoice' }]}
        selectedInvoiceId={0}
        onInvoiceSelected={jest.fn()}
        defaultSelectText={<span>Choose invoice</span>}
      />,
    );

    expect(view).toContain('Paid invoice');
    expect(view).not.toContain('Choose invoice');
  });

  it('shows the placeholder while invoices are unavailable', () => {
    const view = renderToStaticMarkup(
      <PaymentReceiveListField
        invoices={undefined}
        selectedInvoiceId={0}
        onInvoiceSelected={jest.fn()}
        defaultSelectText={<span>Choose invoice</span>}
      />,
    );

    expect(view).toContain('Choose invoice');
  });
});

describe('ListSelect', () => {
  it('uses the controlled invoice over the initial selection', () => {
    const view = renderToStaticMarkup(
      <ListSelect
        items={invoices}
        selectedItem="2"
        selectedItemProp="id"
        initialSelectedItem="1"
        textProp="name"
        popoverProps={{ minimal: true }}
        itemRenderer={(invoice) => <span key={invoice.id}>{invoice.name}</span>}
      />,
    );

    expect(view).toContain('Second invoice');
    expect(view).not.toContain('First invoice');
  });

  it('accepts a zero initial key and passes styles and disabled state through', () => {
    const view = renderToStaticMarkup(
      <ListSelect
        items={invoices}
        initialSelectedItem={0}
        selectedItemProp="code"
        textProp="name"
        className="invoice-picker"
        buttonProps={{ title: 'Choose invoice' }}
        disabled
      />,
    );

    expect(view).toContain('First invoice');
    expect(view).toContain('invoice-picker');
    expect(view).toContain('title="Choose invoice"');
    expect(view).toContain('aria-disabled="true"');
    expect(view).toMatch(/<button [^>]*disabled=/);
  });

  it('shows the placeholder when the controlled selection is cleared', () => {
    const view = renderToStaticMarkup(
      <ListSelect
        items={invoices}
        selectedItem={null}
        initialSelectedItem="1"
        textProp="name"
        defaultText="Choose invoice"
      />,
    );

    expect(view).toContain('Choose invoice');
  });
});
