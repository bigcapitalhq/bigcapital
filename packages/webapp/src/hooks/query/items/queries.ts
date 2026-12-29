import {
  fetchItems,
  fetchItem,
  fetchItemInvoices,
  fetchItemBills,
  fetchItemEstimates,
  fetchItemReceipts,
  fetchItemWarehouses,
  fetchInventoryCostItems,
  createItem,
  editItem,
  deleteItem,
  inactivateItem,
  activateItem,
  validateBulkDeleteItems,
  bulkDeleteItems,
  fetchUnlinkedItemImages,
  uploadUnlinkedItemImages,
} from '@bigcapital/sdk-ts';
import {
  useMutation,
  useQuery,
  useQueryClient,
  UseMutationOptions,
  UseQueryOptions,
} from '@tanstack/react-query';
import { useAuthOrganizationId } from '../../state/authentication';
import { useApiFetcher } from '../../useRequest';
import { itemsCategoriesKeys } from '../items-categories/query-keys';
import { itemsKeys } from './query-keys';
import type {
  Item,
  CreateItemBody,
  CreateItemResponse,
  EditItemBody,
  BulkDeleteItemsBody,
  ValidateBulkDeleteItemsResponse,
  ItemsListResponse,
  ItemAssociatedInvoicesResponse,
  ItemAssociatedBillsResponse,
  ItemAssociatedEstimatesResponse,
  ItemAssociatedReceiptsResponse,
  ItemWarehousesResponse,
  ItemImage,
} from '@bigcapital/sdk-ts';
import type {
  GetInventoryItemsCostQuery,
  GetInventoryItemsCostResponse,
} from '@bigcapital/sdk-ts';

const commonInvalidateQueries = (
  queryClient: ReturnType<typeof useQueryClient>,
) => {
  queryClient.invalidateQueries({ queryKey: itemsKeys.all() });
  queryClient.invalidateQueries({ queryKey: itemsCategoriesKeys.all() });
};

export function useCreateItem(
  props?: UseMutationOptions<CreateItemResponse, Error, CreateItemBody>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (values: CreateItemBody) => createItem(fetcher, values),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useEditItem(
  props?: UseMutationOptions<void, Error, [number, EditItemBody]>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ([id, values]: [number, EditItemBody]) =>
      editItem(fetcher, id, values),
    onSuccess: (_data, [id]) => {
      queryClient.invalidateQueries({ queryKey: itemsKeys.detail(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useDeleteItem(props?: UseMutationOptions<void, Error, number>) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => deleteItem(fetcher, id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: itemsKeys.detail(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useBulkDeleteItems(
  props?: UseMutationOptions<
    void,
    Error,
    { ids: number[]; skipUndeletable?: boolean }
  >,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ({
      ids,
      skipUndeletable = false,
    }: {
      ids: number[];
      skipUndeletable?: boolean;
    }) =>
      bulkDeleteItems(fetcher, { ids, skipUndeletable } as BulkDeleteItemsBody),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useValidateBulkDeleteItems(
  props?: UseMutationOptions<ValidateBulkDeleteItemsResponse, Error, number[]>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: (ids: number[]) =>
      validateBulkDeleteItems(fetcher, {
        ids,
        skipUndeletable: false,
      } as BulkDeleteItemsBody),
  });
}

export function useActivateItem(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => activateItem(fetcher, id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: itemsKeys.detail(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useInactivateItem(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => inactivateItem(fetcher, id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: itemsKeys.detail(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useItems(
  query?: Record<string, unknown>,
  props?: Omit<UseQueryOptions<ItemsListResponse>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    placeholderData: (previousData) => previousData,
    ...props,
    queryKey: itemsKeys.list(query),
    queryFn: () =>
      (
        fetchItems as (
          f: ReturnType<typeof useApiFetcher>,
          q?: Record<string, unknown>,
        ) => Promise<ItemsListResponse>
      )(fetcher, query),
  });
}

export function useRefreshItems() {
  const queryClient = useQueryClient();
  return {
    refresh: () => queryClient.invalidateQueries({ queryKey: itemsKeys.all() }),
  };
}

export function useItem(
  id: number | null | undefined,
  props?: Omit<UseQueryOptions<Item>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: itemsKeys.detail(id),
    queryFn: () => fetchItem(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function useItemAssociatedInvoiceTransactions(
  id: number | null | undefined,
  props?: Omit<
    UseQueryOptions<ItemAssociatedInvoicesResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: itemsKeys.associatedInvoices(id),
    queryFn: () => fetchItemInvoices(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function useItemAssociatedEstimateTransactions(
  id: number | null | undefined,
  props?: Omit<
    UseQueryOptions<ItemAssociatedEstimatesResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: itemsKeys.associatedEstimates(id),
    queryFn: () => fetchItemEstimates(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function useItemAssociatedReceiptTransactions(
  id: number | null | undefined,
  props?: Omit<
    UseQueryOptions<ItemAssociatedReceiptsResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: itemsKeys.associatedReceipts(id),
    queryFn: () => fetchItemReceipts(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function useItemAssociatedBillTransactions(
  id: number | null | undefined,
  props?: Omit<
    UseQueryOptions<ItemAssociatedBillsResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: itemsKeys.associatedBills(id),
    queryFn: () => fetchItemBills(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function useItemWarehouseLocation(
  id: number | null | undefined,
  props?: Omit<UseQueryOptions<ItemWarehousesResponse>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: itemsKeys.warehousesLocation(id),
    queryFn: () => fetchItemWarehouses(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function useItemInventoryCost(
  query?: GetInventoryItemsCostQuery,
  props?: Omit<
    UseQueryOptions<GetInventoryItemsCostResponse['costs']>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: itemsKeys.inventoryCost(query),
    queryFn: () =>
      fetchInventoryCostItems(
        fetcher,
        query as GetInventoryItemsCostQuery,
      ).then((res: GetInventoryItemsCostResponse) => res.costs ?? []),
  });
}

/**
 * Load pictures that can be linked when the item form is saved.
 */
export function useUnlinkedItemImages() {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const organizationId = useAuthOrganizationId();

  return useQuery({
    queryKey: itemsKeys.unlinkedImages(organizationId),
    /**
     * Refresh available pictures whenever the picker opens.
     */
    queryFn: () => fetchUnlinkedItemImages(fetcher),
    gcTime: 0,
    retry: false,
  });
}

/**
 * Stage pictures in this organization's library, ready for selection.
 */
export function useUploadUnlinkedItemImages() {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const queryKey = itemsKeys.unlinkedImages(useAuthOrganizationId());

  return useMutation({
    /**
     * Send originals once and use the server's generated thumbnails for previews.
     */
    mutationFn: (files: File[]) => uploadUnlinkedItemImages(fetcher, files),
    /**
     * Merge uploaded pictures into the library without duplicating a concurrent fetch.
     */
    async onSuccess(images) {
      await queryClient.cancelQueries({ queryKey });
      const needsLibrary = !queryClient.getQueryData(queryKey);
      queryClient.setQueryData<ItemImage[]>(
        queryKey,
        /**
         * Keep newly uploaded files at the front of the gallery.
         */
        (current = []) => {
          const ids = new Set<number>();
          for (const image of images) ids.add(image.id);
          return [
            ...images,
            ...current.filter(
              /**
               * Keep only existing rows outside this upload.
               */
              (image) => !ids.has(image.id),
            ),
          ];
        },
      );
      // Dropping onto the plus tile can finish before the initial library request.
      if (needsLibrary) void queryClient.invalidateQueries({ queryKey });
    },
  });
}
