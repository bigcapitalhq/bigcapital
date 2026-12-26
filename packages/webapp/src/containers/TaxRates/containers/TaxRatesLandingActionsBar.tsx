import {
  Alignment,
  NavbarGroup,
  NavbarDivider,
  Button,
  Classes,
} from '@blueprintjs/core';
import {
  FileArrowInIcon,
  FileArrowOutIcon,
  PlusIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import { useHistory } from 'react-router-dom';
import { useTaxRatesLandingContext } from './TaxRatesLandingProvider';
import {
  DashboardActionsBar,
  DashboardSearchButton,
  FormattedMessage as T,
  Can,
} from '@/components';
import { AbilitySubject, TaxRateAction } from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import {
  withDialogActions,
  WithDialogActionsProps,
} from '@/containers/Dialog/withDialogActions';

/**
 * Tax rates actions bar.
 */
function TaxRatesActionsBar({
  openDialog,
}: Pick<WithDialogActionsProps, 'openDialog'>) {
  const history = useHistory();
  const { searchKeyword, setSearchKeyword, isTaxRatesFetching } =
    useTaxRatesLandingContext();

  // Handle `new item` button click.
  const onClickNewItem = () => {
    openDialog(DialogsName.TaxRateForm);
  };

  const handleImportBtnClick = () => {
    history.push('/tax-rates/import');
  };

  const handleExportBtnClick = () => {
    openDialog(DialogsName.Export, { resource: 'tax_rate' });
  };

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <Can I={TaxRateAction.Create} a={AbilitySubject.TaxRate}>
          <Button
            className={Classes.MINIMAL}
            icon={<PlusIcon />}
            text={'New Tax Rate'}
            onClick={onClickNewItem}
          />
        </Can>
        <NavbarDivider />

        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowInIcon />}
          text={<T id={'import'} />}
          onClick={handleImportBtnClick}
        />
        <Button
          className={Classes.MINIMAL}
          icon={<FileArrowOutIcon />}
          text={<T id={'export'} />}
          onClick={handleExportBtnClick}
        />
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={setSearchKeyword}
          isLoading={isTaxRatesFetching}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const TaxRatesLandingActionsBar = FF.pipe(
  TaxRatesActionsBar,
  withDialogActions,
);
