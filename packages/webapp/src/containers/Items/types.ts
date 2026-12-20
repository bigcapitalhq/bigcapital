import type { ItemImage } from '@bigcapital/sdk-ts';

/** Keep the original photo available until its replacement is saved. */
export type ItemImageDraft = ItemImage & { replaces?: ItemImage };

/**
 * Shared form values shape for the Item form.
 * Field names mirror the SDK `CreateItemBody` / `EditItemBody` (camelCase).
 */
export interface ItemFormValues {
  active: boolean;
  name: string;
  type: ItemFormType;
  code: string;
  inventoryTracking: 'none' | 'batches';
  reorderPoint: string | number;
  unit: string;
  costPrice: string | number;
  sellPrice: string | number;
  costAccountId: number | string;
  sellAccountId: number | string;
  sellTaxRateId: number | string;
  inventoryAccountId: number | string;
  categoryId: number | string;
  sellable: boolean;
  purchasable: boolean;
  sellDescription: string;
  purchaseDescription: string;
  purchaseTaxRateId: number | string;
  /** Ordered saved and newly selected photos, or null until the user edits the gallery. */
  imageDraft: ItemImageDraft[] | null;
  removedImageIds: number[];
}

export type ItemFormType = 'service' | 'non-inventory' | 'inventory';

export type ItemFormSubmitPayload = {
  redirect?: boolean;
};
