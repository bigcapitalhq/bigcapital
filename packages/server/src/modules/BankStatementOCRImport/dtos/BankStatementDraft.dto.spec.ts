import { BankStatementDraftDto } from './BankStatementDraft.dto';
import {
  BankStatementImport,
  BankStatementImportStatus,
} from '../models/BankStatementImport';

/** Verify the persisted messages from existing drafts still identify each scan failure. */
it.each([
  ['Could not queue scan. Retry the statement.', 'QUEUE_FAILED'],
  [
    'Could not scan the statement. Check the document before retrying.',
    'SCAN_FAILED',
  ],
  [
    'Could not save the extracted statement. Retry the scan.',
    'SAVE_SCAN_FAILED',
  ],
  ['Unknown scan failure.', null],
  [null, null],
])('maps the stored failure %s to %s', (errorMessage, errorCode) => {
  const draft = new BankStatementImport();
  draft.status = errorMessage
    ? BankStatementImportStatus.Failed
    : BankStatementImportStatus.Queued;
  draft.errorMessage = errorMessage;

  expect(BankStatementDraftDto.from(draft)).toMatchObject({
    errorCode,
    errorMessage,
  });
});
