import { UploadDocument } from './UploadDocument';

it.each([
  [Buffer.from('فاتورة.pdf').toString('latin1'), 'فاتورة.pdf'],
  [Buffer.from('reçu.png').toString('latin1'), 'reçu.png'],
  ['reçu.png', 'reçu.png'],
  ['فاتورة.pdf', 'فاتورة.pdf'],
  ['receipt.png', 'receipt.png'],
])(
  'preserves the original upload name for %s',
  /**
   * Check multipart filenames as well as names already decoded by the client.
   */
  async (originalname, expected) => {
    const insert = jest.fn();
    const model = jest
      .fn()
      .mockReturnValue({ query: jest.fn().mockReturnValue({ insert }) });
    await new UploadDocument(model).upload({
      originalname,
      key: 'org/file',
      size: 2048,
      mimetype: 'application/octet-stream',
    });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ originName: expected }),
    );
  },
);
