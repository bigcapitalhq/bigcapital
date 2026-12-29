import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { S3Client } from '@aws-sdk/client-s3';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { MULTER_MODULE_OPTIONS } from '@/common/constants/files.constants';
import { AttachmentsModule } from './Attachment.module';

/** Checks the serialized S3 request using the module's actual Multer storage. */
it('uploads attachments without sending an object ACL', async () => {
  const handle = jest.fn().mockResolvedValue({
    response: { statusCode: 200, headers: {}, body: Readable.from([]) },
  });
  const s3 = new S3Client({
    region: 'us-east-1',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    requestHandler: { handle },
  });
  const providers = Reflect.getMetadata(
    MODULE_METADATA.PROVIDERS,
    AttachmentsModule,
  );
  const multerOptions = providers.find(
    /**
     * Selects the storage configuration used by the file interceptor.
     */
    (provider) => provider.provide === MULTER_MODULE_OPTIONS,
  );
  const { storage } = multerOptions.useFactory(
    new ConfigService({ s3: { bucket: 'attachments' } }),
    s3,
    { get: jest.fn().mockReturnValue('organization') },
  );
  const upload = promisify(storage._handleFile.bind(storage));
  await upload(
    {},
    {
      fieldname: 'file',
      stream: Readable.from([Buffer.from('attachment')]),
    },
  );

  const [request] = handle.mock.calls[0];
  expect(request.method).toBe('PUT');
  expect(request.headers).not.toHaveProperty('x-amz-acl');
});
