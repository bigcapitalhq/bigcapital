import { Module, ServiceUnavailableException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { memoryStorage } from 'multer';
import {
  statementConfig,
  type StatementConfig,
} from './BankStatementOCRImport.config';
import { BankStatementOCRImportController } from './BankStatementOCRImport.controller';
import { BankStatementOCRImportService } from './BankStatementOCRImport.service';
import { LlamaExtractProvider } from './providers/LlamaExtract.provider';

const configModule = ConfigModule.forFeature(statementConfig);

@Module({
  imports: [
    configModule,
    MulterModule.registerAsync({
      imports: [configModule],
      inject: [statementConfig.KEY],
      /** Bound the incoming multipart request before storing any bytes in memory. */
      useFactory: (config: StatementConfig): MulterOptions => ({
        storage: memoryStorage(),
        /** Reject disabled uploads before Multer buffers the document. */
        fileFilter(_request, _file, accept) {
          if (!config.enabled) {
            return accept(
              new ServiceUnavailableException(
                'Bank statement OCR is disabled or unconfigured.',
              ),
              false,
            );
          }
          accept(null, true);
        },
        limits: {
          fileSize: config.maxFileSizeMb * 1024 * 1024,
          files: 1,
          fields: 0,
        },
      }),
    }),
  ],
  controllers: [BankStatementOCRImportController],
  providers: [BankStatementOCRImportService, LlamaExtractProvider],
  exports: [
    configModule,
    MulterModule,
    BankStatementOCRImportService,
    LlamaExtractProvider,
  ],
})
export class BankStatementOCRPreviewModule {}
