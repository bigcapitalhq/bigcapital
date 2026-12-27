import { MenuItem, Intent } from '@blueprintjs/core';
import { CaretRightIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import type { ItemRenderer } from '@blueprintjs/select';
import { Choose, T, TextStatus } from '@/components';
import { AbilitySubject, SaleEstimateAction } from '@/constants/abilityOption';
import { NS } from '@/constants/classes';
import { DRAWERS } from '@/constants/drawers';
import { RESOURCES_TYPES } from '@/constants/resourcesTypes';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';

interface EstimateUniversalSearchItemSelectProps
  extends WithDrawerActionsProps {
  resourceType: string;
  resourceId: number;
}

/**
 * Estimate universal search item select action.
 */
function EstimateUniversalSearchSelectComponent({
  // #ownProps
  resourceType,
  resourceId,

  // #withDrawerActions
  openDrawer,
}: EstimateUniversalSearchItemSelectProps) {
  if (resourceType === RESOURCES_TYPES.ESTIMATE) {
    openDrawer(DRAWERS.ESTIMATE_DETAILS, { estimateId: resourceId });
  }
  return null;
}

export const EstimateUniversalSearchSelect = withDrawerActions(
  EstimateUniversalSearchSelectComponent,
);

interface EstimateUniversalSearchReference {
  id: number;
  estimateNumber: string;
  formattedEstimateDate: string;
  formattedAmount: string;
  isDelivered: boolean;
  isApproved: boolean;
  isRejected: boolean;
  customer?: { displayName?: string };
}

interface EstimateUniversalSearchItem {
  id: number;
  text: string;
  label?: string;
  reference: EstimateUniversalSearchReference;
}

/**
 * Status accessor.
 */
interface EstimateStatusProps {
  estimate: EstimateUniversalSearchReference;
}

export const EstimateStatus = ({ estimate }: EstimateStatusProps) => (
  <Choose>
    <Choose.When condition={estimate.isDelivered && estimate.isApproved}>
      <TextStatus intent={Intent.SUCCESS}>
        <T id={'approved'} />
      </TextStatus>
    </Choose.When>
    <Choose.When condition={estimate.isDelivered && estimate.isRejected}>
      <TextStatus intent={Intent.DANGER}>
        <T id={'rejected'} />
      </TextStatus>
    </Choose.When>
    <Choose.When
      condition={
        estimate.isDelivered && !estimate.isRejected && !estimate.isApproved
      }
    >
      <TextStatus intent={Intent.SUCCESS}>
        <T id={'delivered'} />
      </TextStatus>
    </Choose.When>
    <Choose.Otherwise>
      <TextStatus intent={Intent.NONE}>
        <T id={'draft'} />
      </TextStatus>
    </Choose.Otherwise>
  </Choose>
);

/**
 * Estimate universal search item.
 */
export const EstimateUniversalSearchItem: ItemRenderer<
  EstimateUniversalSearchItem
> = (item, { handleClick, modifiers }) => {
  return (
    <MenuItem
      active={modifiers.active}
      text={
        <div>
          <div>{item.text}</div>
          <span className={`${NS}-text-muted`}>
            {item.reference.estimateNumber} <CaretRightIcon />
            {item.reference.formattedEstimateDate}
          </span>
          <div className="amount">{item.reference.formattedAmount}</div>
          <EstimateStatus estimate={item.reference} />
        </div>
      }
      onClick={handleClick}
      className={'universal-search__item--estimate'}
    />
  );
};

/**
 * Transformes the estimates to search items.
 */
const transformEstimatesToSearch = (
  estimate: EstimateUniversalSearchReference,
): EstimateUniversalSearchItem => ({
  id: estimate.id,
  text: estimate.customer?.displayName ?? '',
  label: estimate.formattedAmount ?? '',
  reference: estimate,
});

/**
 * Estimate resource universal search bind configure.
 */
export const universalSearchEstimateBind = () => ({
  resourceType: RESOURCES_TYPES.ESTIMATE,
  optionItemLabel: intl.get('estimates'),
  selectItemAction: EstimateUniversalSearchSelect,
  itemRenderer: EstimateUniversalSearchItem,
  itemSelect: transformEstimatesToSearch,
  permission: {
    ability: SaleEstimateAction.View,
    subject: AbilitySubject.Estimate,
  },
});
