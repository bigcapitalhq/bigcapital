import { validateHeaderValue } from 'http';
import { attachmentHeader } from './attachment-header';

describe('attachmentHeader', () => {
  it('should keep a plain name', () => {
    expect(attachmentHeader('Invoice-INV-0001.pdf')).toBe(
      `attachment; filename="Invoice-INV-0001.pdf"; filename*=UTF-8''Invoice-INV-0001.pdf`,
    );
  });

  it('should accept a number with letters outside Latin-1', () => {
    const header = attachmentHeader('Invoice-СЧ-0001.pdf');

    expect(() =>
      validateHeaderValue('Content-Disposition', header),
    ).not.toThrow();
    expect(header).toBe(
      `attachment; filename="Invoice-__-0001.pdf"; filename*=UTF-8''Invoice-%D0%A1%D0%A7-0001.pdf`,
    );
  });

  it('should not let a quote end the name early', () => {
    expect(attachmentHeader('Invoice-A"1.pdf')).toBe(
      `attachment; filename="Invoice-A_1.pdf"; filename*=UTF-8''Invoice-A%221.pdf`,
    );
  });
});
