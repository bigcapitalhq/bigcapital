import { Button, Tooltip } from '@blueprintjs/core';
import { CalculatorIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import styles from './ItemStockTooltip.module.scss';
import type { Item } from '@bigcapital/sdk-ts';

/**
 * Parses the given stock value to a number, or `null` when it's blank.
 * Decimal columns (the reorder point) are sent by the API as strings.
 */
const toStockNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);

  return Number.isNaN(number) ? null : number;
};

const quantityFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 3,
});

type ItemStock = Pick<Item, 'quantityOnHand' | 'reorderPoint'>;

interface ItemStockTooltipProps {
  item: ItemStock;
}

/**
 * Shows an inventory item's stock below the calculator button.
 */
export function ItemStockTooltip({ item }: ItemStockTooltipProps) {
  const quantityOnHand = toStockNumber(item.quantityOnHand) ?? 0;
  const reorderPoint = toStockNumber(item.reorderPoint);
  const quantityOnHandLabel = intl.get('item_stock_tooltip.quantity_on_hand');

  const content = (
    <dl className={styles.stock} data-testId={'item-stock-tooltip'}>
      <dt>{quantityOnHandLabel}:</dt>
      <dd
        className={quantityOnHand <= 0 ? styles.outOfStockQuantity : undefined}
      >
        {quantityFormatter.format(quantityOnHand)}
      </dd>

      {reorderPoint !== null && (
        <>
          <dt>{intl.get('item_stock_tooltip.reorder_point')}:</dt>
          <dd>{quantityFormatter.format(reorderPoint)}</dd>
        </>
      )}
    </dl>
  );

  return (
    <Tooltip content={content} placement={'bottom'}>
      <Button
        small={true}
        minimal={true}
        icon={<CalculatorIcon />}
        aria-label={quantityOnHandLabel}
      />
    </Tooltip>
  );
}
