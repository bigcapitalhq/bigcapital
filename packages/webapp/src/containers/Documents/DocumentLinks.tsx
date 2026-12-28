import { Spinner } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { transactionLabel } from './documentDetails';
import styles from './Documents.module.scss';
import type { AttachmentLink } from '@bigcapital/sdk-ts';
import { ButtonLink } from '@/components';
import {
  handleViewTransactionDetail,
  hasTransactionDrawer,
} from '@/containers/FinancialStatements/utils/transactionDrawer';
import { useAttachmentLinks } from '@/hooks/query/attachments';
import { useDrawerActions } from '@/hooks/state/dashboard';

interface DocumentLinksProps {
  fileKey: string;
  onClose: () => void;
}

/**
 * Show accessible transaction references independently of the file preview.
 */
export function DocumentLinks({ fileKey, onClose }: DocumentLinksProps) {
  const { data, isLoading, isError, refetch } = useAttachmentLinks(fileKey);
  const { openDrawer } = useDrawerActions();

  /**
   * Reload the linked records without downloading the document again.
   */
  function retry() {
    void refetch();
  }

  /**
   * Open the linked record by ID while displaying its original transaction number.
   */
  function renderLink({ modelRef, modelId, reference }: AttachmentLink) {
    const label =
      modelRef === 'SaleInvoice'
        ? intl.get('documents.sale_invoice')
        : transactionLabel(modelRef);
    const number = reference.startsWith('#') ? reference : `#${reference}`;

    /**
     * Replace the preview with the transaction drawer, keeping the Documents page in place.
     */
    function viewTransaction() {
      onClose();
      handleViewTransactionDetail(
        { referenceType: modelRef, referenceId: modelId },
        openDrawer,
      );
    }

    return (
      <ButtonLink
        type="button"
        key={`${modelRef}-${modelId}`}
        onClick={viewTransaction}
      >
        {label} → <bdi dir="ltr">{number}</bdi>
      </ButtonLink>
    );
  }

  const links = data?.filter(
    /**
     * Only offer links for supported detail drawers.
     */
    (link) => hasTransactionDrawer(link.modelRef),
  );
  if (!isLoading && !isError && !links?.length) return null;

  return (
    <>
      <dt>{intl.get('documents.linked_transactions')}</dt>
      <dd className={styles.transactionLinks}>
        {isLoading ? (
          <Spinner size={16} />
        ) : isError ? (
          <>
            <span role="alert">{intl.get('documents.links_error')}</span>
            <ButtonLink type="button" onClick={retry}>
              {intl.get('report.retry')}
            </ButtonLink>
          </>
        ) : (
          links?.map(renderLink)
        )}
      </dd>
    </>
  );
}
