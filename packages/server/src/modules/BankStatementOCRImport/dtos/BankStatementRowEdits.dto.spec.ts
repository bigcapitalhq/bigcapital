import { BadRequestException } from '@nestjs/common';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { BankStatementRowEditsDto } from './BankStatementRowEdits.dto';

const pipe = new ValidationPipe();
const metadata = { type: 'body', metatype: BankStatementRowEditsDto } as const;

/** Exercise partial corrections and missing-row entry in the same request. */
it('accepts a correction, a restored row and a new signed transaction', async () => {
  const body = {
    revision: 1,
    rows: [
      { id: 1, balance: 0, referenceNo: '0004' },
      { id: 2, isExcluded: false },
      { date: '2024-02-29', amount: -1234.567 },
    ],
  };
  await expect(pipe.transform(body, metadata)).resolves.toEqual(body);
});

/** Check monetary precision, date validity, protected evidence and null identifiers. */
it.each([
  { date: '2026-02-28' },
  { amount: 10 },
  { id: null, date: '2026-02-28', amount: 10 },
  { id: 1, isExcluded: null },
  { id: 1, date: '2026-02-29' },
  { id: 1, date: '2026-02-28T00:00:00Z' },
  { id: 1, amount: null },
  { id: 1, amount: 0 },
  { id: 1, amount: '2.50' },
  { id: 1, amount: -10000000000 },
  { id: 1, amount: 1e-7 },
  { id: 1, balance: 12.3456 },
  { id: 1, referenceNo: 'x'.repeat(256) },
  { id: 1, amount: 1, rawData: {} },
  { id: 1, amount: 1, issues: [] },
])('rejects invalid bank row %j', async (row) => {
  await expect(
    pipe.transform({ revision: 1, rows: [row] }, metadata),
  ).rejects.toBeInstanceOf(BadRequestException);
});

/** Reject missing revision guards, nested arrays and oversized change sets. */
it.each([
  { rows: [{ id: 1, amount: 1 }] },
  { revision: 1, rows: [], status: 'ready' },
  { revision: 1, rows: [[{ id: 1, amount: 1 }]] },
  { revision: 1, rows: Array(501).fill({ date: '2026-02-28', amount: 1 }) },
])('rejects malformed edit envelopes %#', async (body) => {
  await expect(pipe.transform(body, metadata)).rejects.toBeInstanceOf(
    BadRequestException,
  );
});
