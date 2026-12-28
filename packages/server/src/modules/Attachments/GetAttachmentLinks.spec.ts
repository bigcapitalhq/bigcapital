import { Ability } from '@casl/ability';
import type { ModuleRef } from '@nestjs/core';
import { AbilitySubject } from '../Roles/Roles.types';
import { GetAttachmentLinks } from './GetAttachmentLinks';

/**
 * Provide a tenant document and track all lookups of its transaction models.
 */
function setup(links: { modelRef: string; modelId: number }[]) {
  const document = {
    select: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockReturnThis(),
    withGraphFetched: jest.fn().mockReturnThis(),
    modifyGraph: jest.fn().mockReturnThis(),
    throwIfNotFound: jest.fn().mockResolvedValue({ links }),
  };
  const documents = jest
    .fn()
    .mockReturnValue({ query: jest.fn().mockReturnValue(document) });
  const transaction = {
    select: jest.fn().mockReturnThis(),
    findByIds: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    castTo: jest.fn().mockResolvedValue([]),
  };
  const transactions = jest
    .fn()
    .mockReturnValue({ query: jest.fn().mockReturnValue(transaction) });
  const get = jest.fn().mockReturnValue(transactions);
  const service = new GetAttachmentLinks(
    { get } as unknown as ModuleRef,
    documents,
  );
  return { service, document, transaction, get };
}

/** Check grouping, number formatting, missing transactions and permission filtering. */
it('loads only permitted transaction numbers in one query per record type', async () => {
  const { service, document, transaction, get } = setup([
    { modelRef: 'SaleInvoice', modelId: 3 },
    { modelRef: 'Bill', modelId: 4 },
    { modelRef: 'SaleInvoice', modelId: 7 },
    { modelRef: 'SaleInvoice', modelId: 8 },
    { modelRef: 'Unknown', modelId: 10 },
  ]);
  const ability = new Ability([
    { action: 'View', subject: AbilitySubject.SaleInvoice },
  ]);
  transaction.castTo.mockResolvedValue([
    { id: 3, reference: 'INV-0001' },
    { id: 7, reference: null },
  ]);
  await expect(service.get('tenant/file', ability)).resolves.toEqual([
    { modelRef: 'SaleInvoice', modelId: 3, reference: 'INV-0001' },
    { modelRef: 'SaleInvoice', modelId: 7, reference: '7' },
  ]);
  expect(document.findOne).toHaveBeenCalledWith('key', 'tenant/file');
  expect(document.withGraphFetched).toHaveBeenCalledWith('links');
  expect(get.mock.calls).toEqual([['SaleInvoice', { strict: false }]]);
  expect(transaction.select).toHaveBeenCalledWith(
    'id',
    'invoiceNo as reference',
  );
  expect(transaction.findByIds).toHaveBeenCalledWith([3, 7, 8]);
});

it.each([
  ['PaymentReceived', AbilitySubject.PaymentReceive, 'paymentReceiveNo'],
  ['BillPayment', AbilitySubject.PaymentMade, 'paymentNumber'],
])(
  'uses the transaction permission and number field for %s',
  /**
   * Payment models have different names from their authorization subjects.
   */
  async (modelRef, subject, column) => {
    const { service, transaction } = setup([{ modelRef, modelId: 2 }]);
    const ability = new Ability([{ action: 'View', subject }]);
    transaction.castTo.mockResolvedValue([{ id: 2, reference: '002' }]);
    await expect(service.get('tenant/file', ability)).resolves.toEqual([
      { modelRef, modelId: 2, reference: '002' },
    ]);
    expect(transaction.select).toHaveBeenCalledWith(
      'id',
      `${column} as reference`,
    );
  },
);

/** Standalone documents and unknown types never trigger arbitrary model lookups. */
it('returns no links when the attachment has no supported transactions', async () => {
  const { service, get } = setup([{ modelRef: 'Unknown', modelId: 1 }]);
  const admin = new Ability([{ action: 'manage', subject: 'all' }]);
  await expect(service.get('tenant/file', admin)).resolves.toEqual([]);
  expect(get).not.toHaveBeenCalled();
});
