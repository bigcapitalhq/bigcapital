import { PayloadAction, createSlice } from '@reduxjs/toolkit';
import { castArray, uniq } from 'lodash';
import type { RootState } from '@/store/reducers';

interface StorePlaidState {
  plaidToken: string;
  openMatchingTransactionAside: boolean;
  uncategorizedTransactionIdForMatching: number | null;
  openReconcileMatchingTransaction: { isOpen: boolean; pending: number };
  uncategorizedTransactionsSelected: Array<number | string>;
  excludedTransactionsSelected: Array<number | string>;
  transactionsToCategorizeSelected: Array<number | string>;
  enableMultipleCategorization: boolean;
  categorizedTransactionsSelected: Array<number | string>;
  uncategorizedFilter: { fromDate?: string; toDate?: string };
}

export const PlaidSlice = createSlice({
  name: 'plaid',
  initialState: {
    plaidToken: '',
    openMatchingTransactionAside: false,
    uncategorizedTransactionIdForMatching: null,
    openReconcileMatchingTransaction: {
      isOpen: false,
      pending: 0,
    },
    uncategorizedTransactionsSelected: [],
    excludedTransactionsSelected: [],
    transactionsToCategorizeSelected: [],
    enableMultipleCategorization: false,
    categorizedTransactionsSelected: [],

    // Filter
    uncategorizedFilter: {},
  } as StorePlaidState,
  reducers: {
    setPlaidId: (state: StorePlaidState, action: PayloadAction<string>) => {
      state.plaidToken = action.payload;
    },

    resetPlaidId: (state: StorePlaidState) => {
      state.plaidToken = '';
    },

    setUncategorizedTransactionIdForMatching: (
      state: StorePlaidState,
      action: PayloadAction<number>,
    ) => {
      state.openMatchingTransactionAside = true;
      state.uncategorizedTransactionIdForMatching = action.payload;
    },

    closeMatchingTransactionAside: (state: StorePlaidState) => {
      state.openMatchingTransactionAside = false;
      state.uncategorizedTransactionIdForMatching = null;
    },

    openReconcileMatchingTransaction: (
      state: StorePlaidState,
      action: PayloadAction<{ pending: number }>,
    ) => {
      state.openReconcileMatchingTransaction.isOpen = true;
      state.openReconcileMatchingTransaction.pending = action.payload.pending;
    },

    closeReconcileMatchingTransaction: (state: StorePlaidState) => {
      state.openReconcileMatchingTransaction.isOpen = false;
      state.openReconcileMatchingTransaction.pending = 0;
    },

    /**
     * Sets the selected uncategorized transactions.
     * @param {StorePlaidState} state
     * @param {PayloadAction<{ transactionIds: Array<string | number> }>} action
     */
    setUncategorizedTransactionsSelected: (
      state: StorePlaidState,
      action: PayloadAction<{ transactionIds: Array<string | number> }>,
    ) => {
      state.uncategorizedTransactionsSelected = action.payload.transactionIds;
    },

    /**
     * Resets the selected uncategorized transactions.
     * @param {StorePlaidState} state
     */
    resetUncategorizedTransactionsSelected: (state: StorePlaidState) => {
      state.uncategorizedTransactionsSelected = [];
    },

    /**
     * Sets excluded selected transactions.
     * @param {StorePlaidState} state
     * @param {PayloadAction<{ ids: Array<string | number> }>} action
     */
    setExcludedTransactionsSelected: (
      state: StorePlaidState,
      action: PayloadAction<{ ids: Array<string | number> }>,
    ) => {
      state.excludedTransactionsSelected = action.payload.ids;
    },

    /**
     * Resets the excluded selected transactions
     * @param {StorePlaidState} state
     */
    resetExcludedTransactionsSelected: (state: StorePlaidState) => {
      state.excludedTransactionsSelected = [];
    },

    /**
     * Sets the selected transactions to categorize or match.
     * @param {StorePlaidState} state
     * @param {PayloadAction<{ ids: Array<string | number> }>} action
     */
    setTransactionsToCategorizeSelected: (
      state: StorePlaidState,
      action: PayloadAction<{ ids: Array<string | number> }>,
    ) => {
      const ids = castArray(action.payload.ids);

      state.transactionsToCategorizeSelected = ids;
      state.openMatchingTransactionAside = true;
    },

    /**
     * Adds a transaction to selected transactions to categorize or match.
     * @param {StorePlaidState} state
     * @param {PayloadAction<{ id: string | number }>} action
     */
    addTransactionsToCategorizeSelected: (
      state: StorePlaidState,
      action: PayloadAction<{ id: string | number }>,
    ) => {
      state.transactionsToCategorizeSelected = uniq([
        ...state.transactionsToCategorizeSelected,
        action.payload.id,
      ]);
      state.openMatchingTransactionAside = true;
    },

    /**
     * Removes a transaction from the selected transactions to categorize or match.
     * @param {StorePlaidState} state
     * @param {PayloadAction<{ id: string | number }>} action
     */
    removeTransactionsToCategorizeSelected: (
      state: StorePlaidState,
      action: PayloadAction<{ id: string | number }>,
    ) => {
      state.transactionsToCategorizeSelected =
        state.transactionsToCategorizeSelected.filter(
          (t) => t !== action.payload.id,
        );

      if (state.transactionsToCategorizeSelected.length === 0) {
        state.openMatchingTransactionAside = false;
      } else {
        state.openMatchingTransactionAside = true;
      }
    },

    /**
     * Resets the selected transactions to categorize or match.
     * @param {StorePlaidState} state
     */
    resetTransactionsToCategorizeSelected: (state: StorePlaidState) => {
      state.transactionsToCategorizeSelected = [];
      state.openMatchingTransactionAside = false;
    },

    /**
     * Enables/Disables the multiple selection to categorize or match.
     * @param {StorePlaidState} state
     * @param {PayloadAction<{ enable: boolean }>} action
     */
    enableMultipleCategorization: (
      state: StorePlaidState,
      action: PayloadAction<{ enable: boolean }>,
    ) => {
      state.enableMultipleCategorization = action.payload.enable;
    },

    /**
     * Sets the selected ids of the categorized transactions.
     * @param {StorePlaidState}
     * @param {PayloadAction<{ ids: Array<string | number> }>}
     */
    setCategorizedTransactionsSelected: (
      state: StorePlaidState,
      action: PayloadAction<{ ids: Array<string | number> }>,
    ) => {
      state.categorizedTransactionsSelected = action.payload.ids;
    },

    /**
     * Resets the selected categorized transcations.
     * @param {StorePlaidState}
     */
    resetCategorizedTransactionsSelected: (state: StorePlaidState) => {
      state.categorizedTransactionsSelected = [];
    },

    /**
     * Sets the uncategorized transactions filter and clears the previous range’s bulk selections.
     * @param {StorePlaidState} state
     * @param {PayloadAction<{ filter: { fromDate?: string; toDate?: string } }>} action
     */
    setUncategorizedTransactionsFilter: (
      state: StorePlaidState,
      action: PayloadAction<{ filter: { fromDate?: string; toDate?: string } }>,
    ) => {
      const { fromDate, toDate } = action.payload.filter;
      if (
        fromDate !== state.uncategorizedFilter.fromDate ||
        toDate !== state.uncategorizedFilter.toDate
      ) {
        state.uncategorizedTransactionsSelected = [];
        state.excludedTransactionsSelected = [];
      }
      state.uncategorizedFilter = action.payload.filter;
    },

    /**
     * Resets the uncategorized transactions filter and its associated bulk selections.
     * @param {StorePlaidState} state
     */
    resetUncategorizedTranasctionsFilter: (state: StorePlaidState) => {
      state.uncategorizedTransactionsSelected = [];
      state.excludedTransactionsSelected = [];
      state.uncategorizedFilter = {};
    },
  },
});

export const {
  setPlaidId,
  resetPlaidId,
  setUncategorizedTransactionIdForMatching,
  closeMatchingTransactionAside,
  openReconcileMatchingTransaction,
  closeReconcileMatchingTransaction,
  setUncategorizedTransactionsSelected,
  resetUncategorizedTransactionsSelected,
  setExcludedTransactionsSelected,
  resetExcludedTransactionsSelected,
  setTransactionsToCategorizeSelected,
  addTransactionsToCategorizeSelected,
  removeTransactionsToCategorizeSelected,
  resetTransactionsToCategorizeSelected,
  enableMultipleCategorization,
  setCategorizedTransactionsSelected,
  resetCategorizedTransactionsSelected,

  // Uncategorized transactions filter.
  setUncategorizedTransactionsFilter,
  resetUncategorizedTranasctionsFilter,
} = PlaidSlice.actions;

export const getPlaidToken = (state: RootState) => state.plaid.plaidToken;
export const getTransactionsToCategorizeSelected = (state: RootState) =>
  state.plaid.transactionsToCategorizeSelected;

export const getOpenMatchingTransactionAside = (state: RootState) =>
  state.plaid.openMatchingTransactionAside;

export const isMultipleCategorization = (state: RootState) =>
  state.plaid.enableMultipleCategorization;

export const getTransactionsToCategorizeIdsSelected = (state: RootState) =>
  state.plaid.transactionsToCategorizeSelected;

export const getUncategorizedTransactionsFilter = (state: RootState) =>
  state.plaid.uncategorizedFilter;
