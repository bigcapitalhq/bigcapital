import { Button, Intent } from '@blueprintjs/core';
import { useFormikContext } from 'formik';
import { useSendMailItems } from '../SendMailViewDrawer/hooks';
import { SendMailViewFromAddressField } from '../SendMailViewDrawer/SendMailViewFromAddressField';
import { SendMailViewMessageField } from '../SendMailViewDrawer/SendMailViewMessageField';
import { SendMailViewToAddressField } from '../SendMailViewDrawer/SendMailViewToAddressField';
import { useEstimateSendMailBoot } from './EstimateSendMailBoot';
import { useSendEstimateFormatArgsOptions } from './hooks';
import { FCheckbox, FFormGroup, FInputGroup, Group, Stack } from '@/components';
import { useDrawerContext } from '@/components/Drawer/DrawerProvider';
import { useDrawerActions } from '@/hooks/state';
import { useIsDarkMode } from '@/hooks/useDarkMode';

/**
 * Renders the estimate email fields with the organization's available senders.
 */
export function EstimateSendMailFields() {
  const { estimateMailState } = useEstimateSendMailBoot();
  const argOptions = useSendEstimateFormatArgsOptions();
  const items = useSendMailItems();

  return (
    <Stack flex={1}>
      <Stack spacing={0} overflow="auto" flex="1" p={'30px'}>
        <SendMailViewFromAddressField
          fromOptions={estimateMailState?.fromOptions}
        />
        <SendMailViewToAddressField
          toMultiSelectProps={{ items }}
          ccMultiSelectProps={{ items }}
          bccMultiSelectProps={{ items }}
        />
        <FFormGroup label={'Subject'} name={'subject'}>
          <FInputGroup name={'subject'} large fastField />
        </FFormGroup>

        <SendMailViewMessageField argsOptions={argOptions} />

        <Group>
          <FCheckbox name={'attachEstimate'} label={'Attach PDF'} />
        </Group>
      </Stack>

      <EstimateSendMailFooter />
    </Stack>
  );
}

/** Offers dismissal or submission of the estimate email. */
function EstimateSendMailFooter() {
  const { isSubmitting } = useFormikContext();
  const { name } = useDrawerContext();
  const { closeDrawer } = useDrawerActions();
  const isDarkmode = useIsDarkMode();

  /** Dismisses the email without changing the estimate status. */
  const handleClose = () => {
    closeDrawer(name);
  };

  return (
    <Group
      py={'12px'}
      px={'16px'}
      borderTopWidth={'1px'}
      borderTopColor={isDarkmode ? 'rgba(255, 255, 255, 0.2)' : '#d8d8d9'}
      borderTopStyle={'solid'}
      position={'apart'}
    >
      <Group spacing={10} ml={'auto'}>
        <Button
          disabled={isSubmitting}
          onClick={handleClose}
          style={{ minWidth: '65px' }}
        >
          Close
        </Button>

        <Button
          intent={Intent.PRIMARY}
          loading={isSubmitting}
          style={{ minWidth: '85px' }}
          type="submit"
        >
          Send Mail
        </Button>
      </Group>
    </Group>
  );
}
