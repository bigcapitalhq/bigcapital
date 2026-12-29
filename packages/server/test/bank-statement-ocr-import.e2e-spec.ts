import {
  type ExecutionContext,
  Global,
  type INestApplication,
  Module,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PDFDocument } from 'pdf-lib';
import * as sharp from 'sharp';
import request = require('supertest');
import { SerializeInterceptor } from '@/common/interceptors/serialize.interceptor';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { Account } from '@/modules/Accounts/models/Account.model';
import { CashflowAction } from '@/modules/BankingTransactions/types/BankingTransactions.types';
import type { ExtractedBankStatement } from '@/modules/BankStatementOCRImport/BankStatementExtraction.types';
import { statementConfig } from '@/modules/BankStatementOCRImport/BankStatementOCRImport.config';
import { BankStatementOCRPreviewModule } from '@/modules/BankStatementOCRImport/BankStatementOCRPreview.module';
import { LlamaExtractProvider } from '@/modules/BankStatementOCRImport/providers/LlamaExtract.provider';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';

const endpoint = '/banking/accounts/42/statement-imports/extract';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const statement: ExtractedBankStatement = {
  bankName: 'Example Bank',
  currency: 'USD',
  statementStartDate: '2026-01-01',
  statementEndDate: '2026-01-31',
  openingBalance: '100.00',
  closingBalance: '87.50',
  transactions: [
    {
      date: '01/19',
      description: 'Service fee',
      referenceNo: '001',
      deposit: null,
      withdrawal: '12.50',
      credit: null,
      debit: null,
      amount: null,
      balance: '87.50',
    },
  ],
};

/** Builds a valid PDF with the requested number of blank pages. */
async function statementPdf(pages: number): Promise<Buffer> {
  const document = await PDFDocument.create();
  for (let page = 0; page < pages; page++) {
    document.addPage();
  }
  return Buffer.from(await document.save());
}

const findOne = jest.fn();

/** Supplies the tenant account query without connecting to MariaDB. */
function accountModel() {
  return {
    /** Exposes only the account lookup needed to preview a statement. */
    query() {
      return { findOne };
    },
  };
}

@Global()
@Module({
  providers: [{ provide: Account.name, useValue: accountModel }],
  exports: [Account.name],
})
class TestAccountsModule {}

/** Exercises the multipart and permissions pipeline without an external OCR request. */
describe('Bank statement extraction', () => {
  let app: INestApplication;
  const extract = jest.fn<
    ReturnType<LlamaExtractProvider['extract']>,
    Parameters<LlamaExtractProvider['extract']>
  >();
  const can = jest.fn();
  const files: Record<string, Buffer> = { 'statement.png': png };
  const config = {
    enabled: true,
    apiKey: 'test-only',
    maxFileSizeMb: 1,
    maxPages: 50,
  };

  /** Starts only the statement module with a test identity and OCR provider. */
  beforeAll(async () => {
    files['statement.pdf'] = await statementPdf(1);
    files['statement.jpg'] = await sharp(png).jpeg().toBuffer();
    const fixture = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        TestAccountsModule,
        BankStatementOCRPreviewModule,
      ],
    })
      .overrideGuard(AuthorizationGuard)
      .useValue({
        /** Leaves permission enforcement to the real PermissionGuard. */
        canActivate(context: ExecutionContext) {
          context.switchToHttp().getRequest().ability = { can };
          return true;
        },
      })
      .overrideProvider(LlamaExtractProvider)
      .useValue({ extract })
      .overrideProvider(statementConfig.KEY)
      .useValue(config)
      .compile();

    app = fixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    app.useGlobalInterceptors(new SerializeInterceptor(new Reflector()));
    await app.init();
  });

  /** Restores the active account, granted access and OCR result for each request. */
  beforeEach(() => {
    config.enabled = true;
    can.mockReset().mockReturnValue(true);
    findOne.mockReset().mockResolvedValue({ id: 42, currencyCode: 'USD' });
    extract.mockReset().mockResolvedValue({
      statement,
      sources: [{ pageNumber: 1, confidence: 0.95 }],
      usage: null,
    });
  });

  /** Releases the isolated HTTP application. */
  afterAll(async () => {
    await app?.close();
  });

  /** Sends the file through Nest's multipart handling. */
  function upload(contents: Buffer, filename: string) {
    return request(app.getHttpServer())
      .post(endpoint)
      .attach('file', contents, filename);
  }

  it.each(['statement.pdf', 'statement.jpg', 'statement.png'])(
    'returns a signed transaction preview for %s',
    /** Verifies account scoping, normalized amounts and the serialized review fields. */
    async (filename) => {
      const response = await upload(files[filename], filename)
        .expect(200)
        .expect('Cache-Control', 'no-store');

      expect(can).toHaveBeenCalledWith(
        CashflowAction.Create,
        AbilitySubject.Cashflow,
      );
      expect(findOne).toHaveBeenCalledWith({
        id: 42,
        accountType: ACCOUNT_TYPE.BANK,
        active: true,
      });
      expect(extract).toHaveBeenCalledTimes(1);
      expect(extract.mock.calls[0][0].buffer).toEqual(files[filename]);
      expect(response.body).toMatchObject({
        bank_name: 'Example Bank',
        currency_code: 'USD',
        statement_start_date: '2026-01-01',
        statement_end_date: '2026-01-31',
        opening_balance: 100,
        closing_balance: 87.5,
        transactions: [
          {
            date: '2026-01-19',
            description: 'Service fee',
            reference_no: '001',
            amount: -12.5,
            balance: 87.5,
            raw_data: { date: '01/19', withdrawal: '12.50' },
            page_number: 1,
            confidence: 0.95,
            issues: [],
          },
        ],
        usage: null,
      });
    },
  );

  /** Requires a statement before attempting extraction. */
  it('rejects a missing file', async () => {
    await request(app.getHttpServer()).post(endpoint).expect(400);
    expect(extract).not.toHaveBeenCalled();
  });

  /** Skip file decoding and account lookup when the deployment has OCR turned off. */
  it('rejects uploads before processing when OCR is disabled', async () => {
    config.enabled = false;
    await upload(Buffer.from('unreadable'), 'statement.pdf').expect(503);
    expect(findOne).not.toHaveBeenCalled();
    expect(extract).not.toHaveBeenCalled();
  });

  it.each([
    { filename: 'statement.txt', contents: Buffer.from('unsupported') },
    { filename: 'statement.pdf', contents: Buffer.from('plain text') },
    { filename: 'corrupt.pdf', contents: Buffer.from('%PDF-1.4\n%%EOF') },
    { filename: 'statement.jpg', contents: png },
  ])(
    'rejects unsupported or mislabeled content in $filename',
    /** Rejects invalid bytes even if the claimed type is supported. */
    async ({ filename, contents }) => {
      await upload(contents, filename).expect(400);
      expect(extract).not.toHaveBeenCalled();
    },
  );

  /** Enforces the page cap before sending the document to the provider. */
  it('rejects a 51-page PDF', async () => {
    await upload(await statementPdf(51), 'statement.pdf').expect(400);
    expect(extract).not.toHaveBeenCalled();
  });

  /** Enforces the configured file size limit in the multipart interceptor. */
  it('returns 413 for an upload larger than 1 MiB', async () => {
    await upload(Buffer.alloc(1024 * 1024 + 1), 'statement.pdf').expect(413);
    expect(extract).not.toHaveBeenCalled();
  });

  /** Requires an active bank account in the current tenant. */
  it('returns 404 when the account lookup finds no match', async () => {
    findOne.mockResolvedValueOnce(undefined);
    await upload(png, 'statement.png').expect(404);
    expect(extract).not.toHaveBeenCalled();
  });

  /** Denies unauthorized requests before accessing accounts or OCR. */
  it('requires the cashflow create permission', async () => {
    can.mockReturnValueOnce(false);
    await upload(png, 'statement.png').expect(403);
    expect(findOne).not.toHaveBeenCalled();
    expect(extract).not.toHaveBeenCalled();
  });
});
