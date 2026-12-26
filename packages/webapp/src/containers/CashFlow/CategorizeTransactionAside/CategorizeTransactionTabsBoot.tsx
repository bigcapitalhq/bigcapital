import { castArray, uniq } from 'lodash';
import React, { useMemo, useState } from 'react';
import type { TabId } from '@blueprintjs/core';

interface CategorizeTransactionTabsValue {
  uncategorizedTransactionIds: Array<number>;
  selectedTabId: TabId;
  setSelectedTabId: (tabId: TabId) => void;
}

interface CategorizeTransactionTabsBootProps {
  uncategorizedTransactionIds: number | Array<number>;
  children: React.ReactNode;
}

const CategorizeTransactionTabsBootContext =
  React.createContext<CategorizeTransactionTabsValue>(
    {} as CategorizeTransactionTabsValue,
  );

/** Resets the active tab and any in-flight review UI when the selection changes. */
export function CategorizeTransactionTabsBoot({
  uncategorizedTransactionIds,
  children,
}: CategorizeTransactionTabsBootProps) {
  const normalizedIds = useMemo(
    /** Only include a feed transaction once in the current selection. */
    () => uniq(castArray(uncategorizedTransactionIds)),
    [uncategorizedTransactionIds],
  );

  // Use a key prop to force re-render of children when `uncategorizedTransactionIds` changes
  return (
    <TransactionTabsProvider key={normalizedIds.join(',')} ids={normalizedIds}>
      {children}
    </TransactionTabsProvider>
  );
}

/** Lets the category reviewer open matching for the same feed transaction. */
function TransactionTabsProvider({
  ids,
  children,
}: {
  ids: number[];
  children: React.ReactNode;
}) {
  const [selectedTabId, setSelectedTabId] = useState<TabId>('categorize');
  const provider = {
    uncategorizedTransactionIds: ids,
    selectedTabId,
    setSelectedTabId,
  };

  return (
    <CategorizeTransactionTabsBootContext.Provider value={provider}>
      {children}
    </CategorizeTransactionTabsBootContext.Provider>
  );
}

/** Returns the current feed selection and active tab controls. */
export const useCategorizeTransactionTabsBoot = () =>
  React.useContext(CategorizeTransactionTabsBootContext);
