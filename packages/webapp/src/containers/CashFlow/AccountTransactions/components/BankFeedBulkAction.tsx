import { Button, Intent } from '@blueprintjs/core';
import { CircleSlashIcon } from '@blueprintjs/icons/next';
import { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { AppToaster } from '@/components';
import {
  useExcludeUncategorizedTransactions,
  useUnexcludeUncategorizedTransactions,
} from '@/hooks/query/banking';
import { useAlertActions } from '@/hooks/state';

const BulkActionsContext = createContext<{
  container: HTMLDivElement | null;
  setContainer: (element: HTMLDivElement | null) => void;
} | null>(null);

/**
 * Keeps the toolbar target local so mounting it does not re-render the account or table.
 */
export function BankFeedBulkActionsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  return (
    <BulkActionsContext.Provider value={{ container, setContainer }}>
      {children}
    </BulkActionsContext.Provider>
  );
}

/**
 * Reserves the active feed's button position inside the toolbar.
 */
export function BankFeedBulkActionSlot() {
  const target = useContext(BulkActionsContext);
  return <div ref={target?.setContainer} style={{ display: 'contents' }} />;
}

interface BankFeedBulkActionProps {
  feed: 'all' | 'uncategorized' | 'excluded';
  ids: number[];
}

/**
 * Renders the active table's selection in the account toolbar.
 */
export function BankFeedBulkAction({ feed, ids }: BankFeedBulkActionProps) {
  const container = useContext(BulkActionsContext)?.container;
  const { openAlert } = useAlertActions();

  if (!container) return null;

  /**
   * Opens the confirmation to uncategorize the selected transactions in bulk.
   */
  function handleUncategorize() {
    openAlert('uncategorize-transactions-bulk', {
      uncategorizeTransactionsIds: ids,
    });
  }

  return createPortal(
    feed === 'all' ? (
      <Button
        text="Uncategorize"
        onClick={handleUncategorize}
        intent={Intent.DANGER}
        minimal
      />
    ) : (
      <BankFeedExclusionButton restoring={feed === 'excluded'} ids={ids} />
    ),
    container,
  );
}

/**
 * Excludes or restores the current bank feed selection.
 */
function BankFeedExclusionButton({
  restoring,
  ids,
}: {
  restoring: boolean;
  ids: number[];
}) {
  const exclude = useExcludeUncategorizedTransactions();
  const unexclude = useUnexcludeUncategorizedTransactions();
  const mutation = restoring ? unexclude : exclude;

  /**
   * Handles the bulk Exclude and Unexclude buttons for bank feed transactions.
   */
  async function handleExcludeChange() {
    try {
      await mutation.mutateAsync({ ids });
      AppToaster.show({
        message: restoring
          ? 'The selected excluded transactions have been unexcluded.'
          : 'The selected transactions have been excluded.',
        intent: Intent.SUCCESS,
      });
    } catch {
      AppToaster.show({
        message: 'Something went wrong',
        intent: Intent.DANGER,
      });
    }
  }

  return (
    <Button
      icon={<CircleSlashIcon />}
      text={restoring ? 'Unexclude' : 'Exclude'}
      onClick={handleExcludeChange}
      minimal
      intent={Intent.DANGER}
      disabled={mutation.isPending}
    />
  );
}
