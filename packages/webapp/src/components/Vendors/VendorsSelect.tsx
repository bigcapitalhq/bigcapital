import { useFormikContext } from 'formik';
import * as FF from 'fp-ts/function';
import { FSelect } from '../Forms';
import { createNewItemFromQuery, createNewItemRenderer } from './utils';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import type { Vendor } from '@bigcapital/sdk-ts';
import { DRAWERS } from '@/constants/drawers';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useCreateAutofillListener } from '@/hooks/state/autofill';

type VendorOption = Pick<Vendor, 'id' | 'displayName' | 'currencyCode'>;

interface VendorsSelectRootProps extends WithDrawerActionsProps {
  name: string;
  items: unknown[];
  allowCreate?: boolean;
  onItemChange?: (vendor: VendorOption) => void;
  [key: string]: unknown;
}

interface CreatedItem {
  name: string;
}

/**
 * Vendor select.
 */
function VendorsSelectRoot({
  // #withDrawerActions
  openDrawer,

  // #ownProps
  name,
  items,
  allowCreate,

  ...restProps
}: VendorsSelectRootProps) {
  // Maybe inject create new item props to suggest component.
  const maybeCreateNewItemRenderer = allowCreate ? createNewItemRenderer : null;
  const maybeCreateNewItemFromQuery = allowCreate
    ? createNewItemFromQuery
    : null;
  const { setFieldValue } = useFormikContext();

  const autofillRef = useCreateAutofillListener(
    /**
     * Apply the same field and currency changes as a manual vendor selection.
     */
    (vendor: VendorOption) => {
      setFieldValue(name, vendor.id);
      restProps.onItemChange?.(vendor);
    },
  );

  /**
   * Opens the vendor drawer with the current search text.
   */
  const handleCreateItemClick = (item: CreatedItem) => {
    openDrawer(DRAWERS.QUICK_WRITE_VENDOR, {
      autofillRef,
      displayName: item.name,
    });
  };

  return (
    <FSelect
      name={name}
      items={items}
      textAccessor={'displayName'}
      labelAccessor={'formattedBalance'}
      valueAccessor={'id'}
      popoverProps={{ minimal: true, usePortal: true, inline: false }}
      createNewItemRenderer={maybeCreateNewItemRenderer}
      createNewItemFromQuery={maybeCreateNewItemFromQuery}
      onCreateItemSelect={handleCreateItemClick}
      resetOnSelect
      {...restProps}
    />
  );
}

export const VendorsSelect = FF.pipe(VendorsSelectRoot, withDrawerActions);
