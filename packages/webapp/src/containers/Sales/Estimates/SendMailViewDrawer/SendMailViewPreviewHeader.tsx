import { x } from '@xstyled/emotion';
import { useFormikContext } from 'formik';
import type { MailAddress, SendMailViewFormValues } from './_types';
import { Box, Group, Stack } from '@/components';
import { useIsDarkMode } from '@/hooks/useDarkMode';

interface SendViewPreviewHeaderProps {
  mailState?: {
    companyName?: string;
    customerName?: string;
    fromOptions: MailAddress[];
  };
  subject: string;
}

/**
 * Previews the selected sender and recipients as the draft changes.
 */
export function SendViewPreviewHeader({
  mailState,
  subject,
}: SendViewPreviewHeaderProps) {
  const {
    values: { from, to },
  } = useFormikContext<SendMailViewFormValues>();
  const isDarkmode = useIsDarkMode();
  const addressColor = isDarkmode ? 'rgba(255, 255, 255, 0.6)' : '#738091';

  /**
   * Matches the sender address selected in the draft.
   */
  function isSelectedSender(sender: MailAddress) {
    return sender.mail === from[0];
  }

  const senderName =
    mailState?.fromOptions?.find(isSelectedSender)?.label ||
    mailState?.companyName;

  return (
    <Stack
      bg={isDarkmode ? 'var(--color-dark-gray2)' : 'white'}
      borderBottomWidth={'1px'}
      borderBottomStyle={'solid'}
      borderBottomColor={isDarkmode ? 'rgba(255, 255, 255, 0.2)' : '#dcdcdd'}
      padding={'22px 30px'}
      spacing={8}
      position={'sticky'}
      top={0}
      zIndex={1}
    >
      <Box>
        <x.h2 fontWeight={600} fontSize={16}>
          {subject}
        </x.h2>
      </Box>

      <Group display="flex" gap={2}>
        <Group display="flex" alignItems="center" gap={15}>
          <x.abbr
            role="presentation"
            w={'40px'}
            h={'40px'}
            bg={'#daa3e4'}
            fill={'#daa3e4'}
            color={'#3f1946'}
            lineHeight={'40px'}
            textAlign={'center'}
            borderRadius={'40px'}
            fontSize={'14px'}
          >
            {senderName?.trim()[0]?.toUpperCase()}
          </x.abbr>

          <Stack spacing={2}>
            <Group spacing={2}>
              <Box fontWeight={600}>{senderName}</Box>
              <Box color={addressColor}>{formatAddresses(from)}</Box>
            </Group>

            <Box fontSize={'sm'} color={addressColor}>
              Send to: {mailState?.customerName} {formatAddresses(to)}
            </Box>
          </Stack>
        </Group>
      </Group>
    </Stack>
  );
}

/**
 * Formats the addresses for the preview's email header.
 */
function formatAddresses(addresses: string[]): string {
  return addresses.length ? `<${addresses.join('> <')}>` : '';
}
