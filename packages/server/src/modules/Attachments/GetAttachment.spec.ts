import { GetAttachment } from './GetAttachment';

/** Checks that a page contains one entry per document and only exposes record types. */
it('lists uploaded documents with or without linked records', async () => {
  const upload = {
    id: 4,
    key: 'tenant/file',
    originName: 'receipt.pdf',
    size: 234,
    mimeType: 'application/pdf',
    createdAt: new Date('2026-12-24T12:00:00Z'),
  };
  const standalone = { ...upload, id: 3, key: 'tenant/other-file' };
  const query = {
    whereNotNull: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    withGraphFetched: jest.fn().mockReturnThis(),
    modifyGraph: jest.fn().mockReturnThis(),
    page: jest.fn().mockResolvedValue({
      results: [
        {
          ...upload,
          links: [
            { modelRef: 'Bill', modelId: 7 },
            { modelRef: 'Expense', modelId: 9 },
          ],
        },
        { ...standalone, links: [] },
      ],
      total: 6,
    }),
  };
  const documents = jest
    .fn()
    .mockReturnValue({ query: jest.fn().mockReturnValue(query) });
  const service = new GetAttachment(null, null, documents);

  await expect(
    service.getAttachments({ page: 2, pageSize: 2 }),
  ).resolves.toEqual({
    documents: [
      { ...upload, modelRefs: ['Bill', 'Expense'] },
      { ...standalone, modelRefs: [] },
    ],
    total: 6,
  });
  expect(query.whereNotNull.mock.calls).toEqual([['originName'], ['size']]);
  expect(query.withGraphFetched).toHaveBeenCalledWith('links');
  const links = { distinct: jest.fn().mockReturnThis(), orderBy: jest.fn() };
  const [, selectCategories] = query.modifyGraph.mock.calls[0];
  selectCategories(links);
  expect(links.distinct).toHaveBeenCalledWith('documentId', 'modelRef');
  expect(query.orderBy.mock.calls).toEqual([
    ['createdAt', 'desc'],
    ['id', 'desc'],
  ]);
  expect(query.page).toHaveBeenCalledWith(1, 2);
});
