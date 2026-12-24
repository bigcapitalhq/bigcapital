import { BadRequestException } from '@nestjs/common';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { BulkSaveBatchesDto } from './BulkSaveBatches.dto';

describe('BulkSaveBatchesDto', () => {
  const pipe = new ValidationPipe();
  const metadata = { type: 'body', metatype: BulkSaveBatchesDto } as const;

  it('accepts batch details without an opening quantity', async () => {
    await expect(
      pipe.transform(
        { itemId: 1, batches: [{ batchNumber: 'B-1' }] },
        metadata,
      ),
    ).resolves.toBeInstanceOf(BulkSaveBatchesDto);
  });

  it('rejects old purchase payloads before receipt quantity becomes opening stock', async () => {
    await expect(
      pipe.transform(
        {
          itemId: 1,
          batches: [
            { batchNumber: 'B-1', quantity: 5, sourceTransactionType: 'Bill' },
          ],
        },
        metadata,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
