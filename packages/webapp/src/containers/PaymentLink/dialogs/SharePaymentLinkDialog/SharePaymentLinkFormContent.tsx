import {
  Button,
  Classes,
  DialogBody,
  DialogFooter,
  FormGroup,
  InputGroup,
  Intent,
  Position,
  Tooltip,
} from '@blueprintjs/core';
import {
  CalendarIcon,
  CaretDownIcon,
  ClipboardIcon,
} from '@blueprintjs/icons/next';
import { useFormikContext } from 'formik';
import { useSharePaymentLink } from './SharePaymentLinkProvider';
import {
  DialogFooterActions,
  FDateInput,
  FFormGroup,
  FSelect,
  Stack,
} from '@/components';
import { useDialogContext } from '@/components/Dialog/DialogProvider';
import { useDateInputFormatter } from '@/hooks';
import { useDialogActions } from '@/hooks/state';
import { useClipboard } from '@/hooks/utils/useClipboard';

export function SharePaymentLinkFormContent() {
  const { url } = useSharePaymentLink();
  const { closeDialog } = useDialogActions();
  const { name } = useDialogContext();
  const { isSubmitting } = useFormikContext();

  const clipboard = useClipboard();
  const dateInputFormatter = useDateInputFormatter();

  const handleCopyBtnClick = () => {
    clipboard.copy(url);
  };
  const handleCancelBtnClick = () => {
    closeDialog(name);
  };

  return (
    <>
      <DialogBody>
        <Stack spacing={0}>
          <FFormGroup
            name={'publicity'}
            label={'Visibility'}
            style={{ marginBottom: 10 }}
            inline
          >
            <FSelect
              name={'publicity'}
              items={[
                { value: 'private', text: 'Private' },
                { value: 'public', text: 'Public' },
              ]}
              input={({
                activeItem,
                text,
                label,
                value,
              }: {
                activeItem?: unknown;
                text?: string;
                label?: string;
                value?: unknown;
              }) => (
                <Button
                  text={text || 'Select an item ...'}
                  rightIcon={<CaretDownIcon />}
                  minimal
                />
              )}
              searchable={false}
              fastField
            />
          </FFormGroup>

          <p className={Classes.TEXT_MUTED} style={{ marginBottom: 20 }}>
            Select an expiration date and generate the link to share it with
            your customer. Remember that anyone who has access to this link can
            view, print or download it.
          </p>

          <FFormGroup
            name={'expiryDate'}
            label={'Expiration Date'}
            helperText={
              'By default, the link is set to expire 90 days from today.'
            }
            fastField
          >
            <FDateInput
              name={'expiryDate'}
              popoverProps={{ position: Position.BOTTOM, minimal: true }}
              {...dateInputFormatter}
              inputProps={{
                fill: true,
                style: { minWidth: 260 },
                leftElement: <CalendarIcon />,
              }}
              fastField
            />
          </FFormGroup>

          {url && (
            // `name` is not part of Blueprint's `IFormGroupProps` and was
            // silently ignored; dropped here to satisfy the typings.
            <FormGroup label={'Payment Link'}>
              <InputGroup
                name={'link'}
                value={url}
                disabled
                leftElement={
                  <Tooltip content="Copy to clipboard" position={Position.TOP}>
                    <Button
                      onClick={handleCopyBtnClick}
                      minimal
                      icon={<ClipboardIcon />}
                    />
                  </Tooltip>
                }
              />
            </FormGroup>
          )}
        </Stack>
      </DialogBody>

      <DialogFooter>
        <DialogFooterActions>
          {url ? (
            <Button intent={Intent.PRIMARY} onClick={handleCopyBtnClick}>
              Copy Link
            </Button>
          ) : (
            <>
              <Button onClick={handleCancelBtnClick}>Cancel</Button>
              <Button
                type={'submit'}
                intent={Intent.PRIMARY}
                loading={isSubmitting}
                style={{ minWidth: 100 }}
              >
                Generate
              </Button>
            </>
          )}
        </DialogFooterActions>
      </DialogFooter>
    </>
  );
}
