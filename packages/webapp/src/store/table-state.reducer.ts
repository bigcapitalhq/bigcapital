import type { TableQuery } from './store.types';

const TYPES = {
  TABLE_STATE_SET: 'TABLE_STATE_SET',
  TABLE_STATE_RESET: 'TABLE_STATE_RESET',
};

export const createTableStateReducers = (
  RESOURCE_NAME: string,
  defaultTableQuery: Partial<TableQuery> = {},
) => ({
  [`${RESOURCE_NAME}/${TYPES.TABLE_STATE_SET}`]: (
    state: { tableState: Partial<TableQuery> },
    action: { payload: { queries: Partial<TableQuery> } },
  ) => {
    const { queries } = action.payload;

    const nextState: Partial<TableQuery> = {
      ...state.tableState,
      ...queries,
      // Reset the pagination once the filter roles or search keyword change,
      // otherwise the list may request a page that no longer exists.
      ...((queries.filterRoles !== undefined ||
        queries.searchKeyword !== undefined) &&
      queries.pageIndex === undefined
        ? { pageIndex: 0 }
        : {}),
    };

    if (!nextState.searchKeyword) {
      delete nextState.searchKeyword;
    }

    state.tableState = nextState;
  },

  [`${RESOURCE_NAME}/${TYPES.TABLE_STATE_RESET}`]: (state: {
    tableState: Partial<TableQuery>;
  }) => {
    state.tableState = { ...defaultTableQuery };
  },
});
