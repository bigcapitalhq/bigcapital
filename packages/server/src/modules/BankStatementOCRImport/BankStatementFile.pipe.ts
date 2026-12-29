import {
  BadRequestException,
  Inject,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import * as sharp from 'sharp';
import {
  statementConfig,
  type StatementConfig,
} from './BankStatementOCRImport.config';

@Injectable()
export class BankStatementFilePipe implements PipeTransform {
  /** Loads the page limit applied before a document leaves Bigcapital. */
  constructor(
    @Inject(statementConfig.KEY) private readonly config: StatementConfig,
  ) {}

  /** Checks the declared format against the actual document and rejects partial scans. */
  public async transform(
    file?: Express.Multer.File,
  ): Promise<Express.Multer.File> {
    if (!file?.buffer.length)
      throw new BadRequestException('A non-empty statement file is required.');
    if (file.mimetype === 'application/pdf') {
      const pages = await this.pdfPageCount(file.buffer);
      if (pages < 1 || pages > this.config.maxPages) {
        throw new BadRequestException(
          'A statement must contain between 1 and ' +
            this.config.maxPages +
            ' pages.',
        );
      }
      return file;
    }
    if (file.mimetype === 'image/png' || file.mimetype === 'image/jpeg') {
      const image = await sharp(file.buffer)
        .metadata()
        .catch(
          /** Treat unreadable image headers as invalid input. */
          () => null,
        );
      if (image && 'image/' + image.format === file.mimetype) return file;
    }
    throw new BadRequestException(
      'Upload a valid PDF, PNG or JPEG bank statement.',
    );
  }

  /** Parse the PDF locally so encrypted or oversized documents never incur OCR charges. */
  private async pdfPageCount(buffer: Buffer): Promise<number> {
    try {
      if (!buffer.subarray(0, 5).equals(Buffer.from('%PDF-')))
        throw new Error('Missing PDF header');
      const pdf = await PDFDocument.load(buffer, {
        updateMetadata: false,
        throwOnInvalidObject: true,
      });
      return pdf.getPageCount();
    } catch {
      throw new BadRequestException(
        'Upload a readable PDF without password protection.',
      );
    }
  }
}
