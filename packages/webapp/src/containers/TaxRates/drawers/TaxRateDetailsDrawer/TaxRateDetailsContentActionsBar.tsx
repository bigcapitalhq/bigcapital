import {
  Button,
  Classes,
  Intent,
  Menu,
  MenuItem,
  NavbarDivider,
  NavbarGroup,
  Popover,
  PopoverInteractionKind,
  Position,
} from '@blueprintjs/core';
import { DotsThreeIcon, PencilIcon, TrashIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import { useTaxRateDetailsContext } from './TaxRateDetailsContentBoot';
import { AppToaster, Can, DrawerActionsBar } from '@/components';
import { AbilitySubject, TaxRateAction } from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import {
  withAlertActions,
  WithAlertActionsProps,
} from '@/containers/Alert/withAlertActions';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import {
  useActivateTaxRate,
  useInactivateTaxRate,
} from '@/hooks/query/tax-rates';

interface TaxRateDetailsContentActionsBarInnerProps
  extends Pick<WithDialogActionsProps, 'openDialog'>,
    Pick<WithAlertActionsProps, 'openAlert'> {}

/**
 * Tax rate details content actions bar.
 * @returns {JSX.Element}
 */
function TaxRateDetailsContentActionsBarInner({
  openDialog,
  openAlert,
}: TaxRateDetailsContentActionsBarInnerProps) {
  const { taxRateId, taxRate } = useTaxRateDetailsContext();

  const { mutateAsync: activateTaxRateMutate } = useActivateTaxRate();
  const { mutateAsync: inactivateTaxRateMutate } = useInactivateTaxRate();

  // Handle edit tax rate.
  const handleEditTaxRate = () => {
    openDialog(DialogsName.TaxRateForm, { id: taxRateId });
  };
  // Handle delete tax rate.
  const handleDeleteTaxRate = () => {
    openAlert('tax-rate-delete', { taxRateId });
  };
  // Handle activate tax rate.
  const handleActivateTaxRate = () => {
    activateTaxRateMutate(taxRateId)
      .then(() => {
        AppToaster.show({
          message: 'The tax rate has been activated successfully.',
          intent: Intent.SUCCESS,
        });
      })
      .catch(() => {
        AppToaster.show({
          message: 'Something went wrong.',
          intent: Intent.DANGER,
        });
      });
  };
  // Handle inactivate tax rate.
  const handleInactivateTaxRate = () => {
    inactivateTaxRateMutate(taxRateId)
      .then(() => {
        AppToaster.show({
          message: 'The tax rate has been inactivated successfully.',
          intent: Intent.SUCCESS,
        });
      })
      .catch(() => {
        AppToaster.show({
          message: 'Something went wrong.',
          intent: Intent.DANGER,
        });
      });
  };

  return (
    <DrawerActionsBar>
      <NavbarGroup>
        <Can I={TaxRateAction.Edit} a={AbilitySubject.TaxRate}>
          <Button
            className={Classes.MINIMAL}
            icon={<PencilIcon />}
            text={'Edit Tax Rate'}
            onClick={handleEditTaxRate}
          />
        </Can>
        <Can I={TaxRateAction.Delete} a={AbilitySubject.Item}>
          <NavbarDivider />
          <Button
            className={Classes.MINIMAL}
            text={'Delete'}
            icon={<TrashIcon />}
            intent={Intent.DANGER}
            onClick={handleDeleteTaxRate}
          />
        </Can>

        <Can I={TaxRateAction.Edit} a={AbilitySubject.TaxRate}>
          <NavbarDivider />
          <Popover
            minimal={true}
            interactionKind={PopoverInteractionKind.CLICK}
            position={Position.BOTTOM_LEFT}
            modifiers={{
              offset: { options: { offset: [0, 4] } },
            }}
            content={
              <Menu>
                {!taxRate?.active && (
                  <MenuItem
                    text={'Activate Tax Rate'}
                    onClick={handleActivateTaxRate}
                  />
                )}
                {!!taxRate?.active && (
                  <MenuItem
                    text={'Inactivate Tax Rate'}
                    onClick={handleInactivateTaxRate}
                  />
                )}
              </Menu>
            }
          >
            <Button
              icon={<DotsThreeIcon style={{ transform: 'rotate(90deg)' }} />}
              minimal={true}
            />
          </Popover>
        </Can>
      </NavbarGroup>
    </DrawerActionsBar>
  );
}

export const TaxRateDetailsContentActionsBar = FF.pipe(
  TaxRateDetailsContentActionsBarInner,
  withAlertActions,
  withDialogActions,
  withDrawerActions,
);
