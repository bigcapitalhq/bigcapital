import { useFormikContext } from 'formik';
import * as FF from 'fp-ts/function';
import { FSelect } from '../Forms';
import { createNewItemFromQuery, createNewItemRenderer } from './utils';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import type { Customer } from '@bigcapital/sdk-ts';
import { DRAWERS } from '@/constants/drawers';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { useCreateAutofillListener } from '@/hooks/state/autofill';

type CustomerOption = Pick<Customer, 'id' | 'displayName' | 'currencyCode'>;

interface CustomerSelectRootProps extends WithDrawerActionsProps {
  items: unknown[];
  allowCreate?: boolean;
  onItemChange?: (customer: CustomerOption) => void;
  name: string;
  [key: string]: unknown;
}

interface CreatedItem {
  name: string;
}

/**
 * Customer select field.
 */
function CustomerSelectRoot({
  // #withDrawerActions
  openDrawer,

  // #ownProps
  items,
  allowCreate,
  name,
  ...props
}: CustomerSelectRootProps) {
  // Maybe inject create new item props to suggest component.
  const maybeCreateNewItemRenderer = allowCreate ? createNewItemRenderer : null;
  const maybeCreateNewItemFromQuery = allowCreate
    ? createNewItemFromQuery
    : null;
  const { setFieldValue } = useFormikContext();

  const autofillRef = useCreateAutofillListener(
    /**
     * Apply the same field and currency changes as a manual customer selection.
     */
    (customer: CustomerOption) => {
      setFieldValue(name, customer.id);
      props.onItemChange?.(customer);
    },
  );
  /**
   * Opens the customer drawer with the current search text.
   */
  const handleCreateItemClick = (item: CreatedItem) => {
    const displayName = item.name;
    openDrawer(DRAWERS.QUICK_CREATE_CUSTOMER, { autofillRef, displayName });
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
      {...props}
    />
  );
}

export const CustomersSelect = FF.pipe(CustomerSelectRoot, withDrawerActions);
