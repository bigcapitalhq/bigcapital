import { Intent, Menu, MenuDivider, MenuItem } from '@blueprintjs/core';
import {
  FileLinesIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import type { TaxRate } from '@bigcapital/sdk-ts';
import { Can } from '@/components';
import { AbilitySubject, TaxRateAction } from '@/constants/abilityOption';
import { safeCallback } from '@/utils';

interface TaxRatesTableActionsMenuProps {
  payload: {
    onEdit: (taxRate: TaxRate) => void;
    onDelete: (taxRate: TaxRate) => void;
    onViewDetails: (taxRate: TaxRate) => void;
    onActivate: (taxRate: TaxRate) => void;
    onInactivate: (taxRate: TaxRate) => void;
  };
  row: {
    original: TaxRate;
  };
}

/**
 * Tax rates table actions menu.
 * @returns {JSX.Element}
 */
export function TaxRatesTableActionsMenu({
  payload: { onEdit, onDelete, onViewDetails, onActivate, onInactivate },
  row: { original },
}: TaxRatesTableActionsMenuProps) {
  return (
    <Menu>
      <MenuItem
        icon={<FileLinesIcon />}
        text={'View Details'}
        onClick={safeCallback(onViewDetails, original)}
      />
      <Can I={TaxRateAction.Edit} a={AbilitySubject.TaxRate}>
        <MenuDivider />
        <MenuItem
          icon={<PencilIcon />}
          text={'Edit Tax Rate'}
          onClick={safeCallback(onEdit, original)}
        />
      </Can>
      <MenuDivider />
      {!original.active && (
        <MenuItem
          icon={<PlayIcon />}
          text={'Activate Tax Rate'}
          onClick={safeCallback(onActivate, original)}
        />
      )}
      {!!original.active && (
        <MenuItem
          icon={<PauseIcon />}
          text={'Inactivate Tax Rate'}
          onClick={safeCallback(onInactivate, original)}
        />
      )}
      <Can I={TaxRateAction.Delete} a={AbilitySubject.TaxRate}>
        <MenuDivider />
        <MenuItem
          text={'Delete Tax Rate'}
          intent={Intent.DANGER}
          onClick={safeCallback(onDelete, original)}
          icon={<TrashIcon />}
        />
      </Can>
    </Menu>
  );
}
