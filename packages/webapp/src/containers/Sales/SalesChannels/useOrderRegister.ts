import { Intent } from '@blueprintjs/core';
import { rowSelectionFeature } from '@tanstack/react-table';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import type {
  ChannelRecord,
  ChannelRecordsParams,
  SalesChannel,
} from '@/hooks/query/sales-channels/queries';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import type {
  PaginationState,
  SortingState,
  Updater,
} from '@tanstack/react-table';
import { AppToaster } from '@/components';
import { useTableRowSelection } from '@/components/Datatable/blueprintTable';
import { useSalesChannelRecords } from '@/hooks/query/sales-channels/queries';

const maxSelection = 100;
const pageSizeOptions = [25, 50, maxSelection];

export interface OrderFilters {
  search: string;
  status: NonNullable<ChannelRecordsParams['status']>;
}

interface Selection {
  orders: ChannelRecord[];
  selecting?: boolean;
  selectableCount?: number;
}

const emptySelection: Selection = { orders: [] };

interface SelectionHeader {
  allSelected: boolean;
  toggleAll: () => void;
}

// TanStack's default header only knows about the rows loaded on the current page.
const registerFeatures: BP_TableFeatures = {
  rowSelectionFeature: {
    ...rowSelectionFeature,
    /** Keep the built-in row controls and delegate the header to the full filtered register. */
    constructTableAPIs(table) {
      rowSelectionFeature.constructTableAPIs?.(table);
      /** Read the latest controlled selection from the table options. */
      function header() {
        return table.options.meta as SelectionHeader;
      }
      Object.assign(table, {
        /** Report whether all matching orders are selected across pages. */
        getIsAllRowsSelected: () => header().allSelected,
        /** Handle the header checkbox separately from individual and range selections. */
        getToggleAllRowsSelectedHandler: () => header().toggleAll,
      });
    },
  },
};

/**
 * Protect an order as soon as either accounting document is linked.
 */
export function isPosted(order: ChannelRecord) {
  return order.status === 'posted' || !!order.invoiceId || !!order.paymentId;
}

/** Warn before replacing the current selection with an oversized batch. */
function warnSelectionLimit() {
  AppToaster.show({
    intent: Intent.WARNING,
    message: intl.get('sales_channels.selection_limit', {
      count: maxSelection,
    }),
  });
}

/**
 * Filters synced orders by status and search text across all pages.
 */
export function useOrderRegister(
  channelId: number,
  channel: SalesChannel | undefined,
  canRefresh: boolean,
) {
  const [filters, setFilters] = useState<OrderFilters>({
    search: '',
    status: 'all',
  });
  const [search, setSearch] = useState('');
  const term = filters.search.trim();
  const searching = search !== term;
  // Preserves the current page when unrelated store controls change.
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: pageSizeOptions[0],
  });
  const [sorting, setSorting] = useState<SortingState>([]);
  const [selection, setSelection] = useState(emptySelection);
  const selected = selection.orders;
  const active = channel?.status === 'connected' && channel.configured;
  const sort = sorting[0];
  const query = useSalesChannelRecords(
    channelId,
    {
      page: pagination.pageIndex + 1,
      pageSize: pagination.pageSize,
      search: search || undefined,
      status: filters.status === 'all' ? undefined : filters.status,
      sortBy: sort?.id as ChannelRecordsParams['sortBy'],
      sortOrder: sort && (sort.desc ? 'desc' : 'asc'),
    },
    canRefresh && active && !selection.selecting && !searching,
  );
  const rows = query.data?.data ?? [];
  const total = query.data?.pagination.total ?? 0;
  const filtered = filters.status !== 'all' || !!filters.search;
  const selectable = rows.filter(
    /** Include only unposted orders eligible for a bulk decision. */
    (order) => !isPosted(order),
  );
  const selectableCount =
    rows.length === total
      ? selectable.length
      : (selection.selectableCount ?? total);
  const allSelected =
    selected.length > 0 && selected.length === selectableCount;

  /**
   * Remove all checked orders, including selections on other pages.
   */
  function clearSelection() {
    setSelection(emptySelection);
  }

  useEffect(
    /** A new store version or sync invalidates previously reviewed orders. */
    clearSelection,
    [channel?.version, channel?.lastSyncAt, active],
  );

  useEffect(
    /** A refreshed register must never silently replace the revisions the user selected. */
    () => {
      if (!selected.length || !query.data) return;
      const { data, pagination } = query.data;
      const complete = data.length === pagination.total;
      for (const order of selected) {
        const current = data.find(
          /** Check the selected orders that reappear on this page. */
          (row) => row.id === order.id,
        );
        if (current ? current.revision !== order.revision : complete) {
          clearSelection();
          return;
        }
      }
    },
    [selected, query.data],
  );

  /** Return to the first page while preserving the user's chosen page size. */
  function firstPage() {
    setPagination(
      /** Keep the page size selected in the table footer. */
      (current) => ({ ...current, pageIndex: 0 }),
    );
  }

  useEffect(
    /** Avoid reviewing the full register for every keystroke in the search box. */
    () => {
      if (!searching) return;
      const timer = window.setTimeout(
        /** Change the search term and page in one request. */
        () => {
          setSearch(term);
          firstPage();
        },
        250,
      );
      /** Cancel the previous search when the user types again or switches stores. */
      return () => window.clearTimeout(timer);
    },
    [term, searching],
  );

  /**
   * Deselect orders before a filter change can hide them.
   */
  function changeFilters(next: OrderFilters) {
    clearSelection();
    setFilters(next);
    if (next.status !== filters.status || !next.search.trim()) {
      setSearch(next.search.trim());
      firstPage();
    }
  }

  /** Apply one sort column to every page of the current register. */
  function changeSorting(next: Updater<SortingState>) {
    firstPage();
    setSorting(next);
  }

  /**
   * Retain the original order revisions while selecting across pages.
   */
  function selectOrders(ids: number[]) {
    if (!canRefresh || !active || selection.selecting) return;
    if (ids.length > maxSelection) return warnSelectionLimit();
    const checked = new Set(ids);
    const orders = selected.filter(
      /** Bind the selected orders to the register in which they were checked. */
      (order) => checked.delete(order.id),
    );
    for (const order of selectable) {
      // Ignore any posted order even if a range selection includes its row.
      if (checked.has(order.id)) orders.push(order);
    }
    setSelection({ ...selection, orders });
  }

  /** Fetch at most one bulk action's worth of matching orders when selecting across pages. */
  async function toggleAll() {
    if (!canRefresh || !active || selection.selecting) return;
    if (allSelected) return clearSelection();
    if (rows.length === total) return setSelection({ orders: selectable });
    const pending = { ...selection, selecting: true };
    setSelection(pending);
    let next = selection;
    try {
      const result = await query.fetchSelectable();
      if (result.pagination.total > maxSelection) return warnSelectionLimit();
      const reviewed = new Map<number, ChannelRecord>();
      for (const order of selected) reviewed.set(order.id, order);
      next = {
        orders: result.data.map(
          /** Keep previously reviewed revisions even when the order is off this page. */
          (order) => reviewed.get(order.id) ?? order,
        ),
        selectableCount: result.pagination.total,
      };
    } catch {
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get('sales_channels.load_error'),
      });
    } finally {
      setSelection(
        /** Discard a response after a filter change, refresh or newer selection. */
        (current) => (current === pending ? next : current),
      );
    }
  }

  const rowSelection = useTableRowSelection(
    selected.map(
      /** Match the stable order IDs used by the table. */
      (order) => order.id,
    ),
    selectOrders,
  );
  return {
    query,
    filters,
    changeFilters,
    clearSelection,
    selected,
    searching,
    selecting: !!selection.selecting,
    hasOrders: !query.data || total > 0 || filtered || pagination.pageIndex > 0,
    table: {
      data: rows,
      rowCount: total,
      pageSizeOptions,
      state: { pagination, sorting },
      onPaginationChange: setPagination,
      onSortingChange: changeSorting,
      features: registerFeatures,
      meta: { allSelected, toggleAll } satisfies SelectionHeader,
      ...rowSelection,
    },
  };
}
