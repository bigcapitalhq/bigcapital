import { Divider } from '@blueprintjs/core';
import { css } from '@emotion/css';
import { ItemFormBasicSection } from './ItemFormBasicSection';
import { ItemFormInventorySection } from './ItemFormInventorySection';
import { ItemFormPurchasingSection } from './ItemFormPurchasingSection';
import { ItemFormSellingSection } from './ItemFormSellingSection';
import { Box } from '@/components';

const itemFormSectionDividerClass = css`
  margin: 20px 0;
`;

/**
 * Renders the detail sections inside the item form card.
 */
export function ItemFormSections() {
  return (
    <Box>
      <ItemFormBasicSection />
      <Divider className={itemFormSectionDividerClass} />

      <ItemFormSellingSection />
      <Divider className={itemFormSectionDividerClass} />

      <ItemFormPurchasingSection />
      <Divider className={itemFormSectionDividerClass} />

      <ItemFormInventorySection />
    </Box>
  );
}
