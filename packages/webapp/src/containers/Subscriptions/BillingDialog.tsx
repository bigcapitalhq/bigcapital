import { Button, Classes, Dialog, H2, IconSize } from '@blueprintjs/core';
import { XIcon } from '@blueprintjs/icons/next';
import { useId } from 'react';
import intl from 'react-intl-universal';
import type { DialogProps } from '@blueprintjs/core';

type BillingDialogProps = Pick<
  DialogProps,
  'children' | 'className' | 'isOpen' | 'onClose' | 'title'
>;

/**
 * Keep Blueprint's dialog layout while translating its built-in close button label.
 */
export function BillingDialog({
  children,
  title,
  onClose,
  ...props
}: BillingDialogProps) {
  const titleId = useId();

  return (
    <Dialog {...props} onClose={onClose} aria-labelledby={titleId}>
      <div className={Classes.DIALOG_HEADER}>
        <H2 id={titleId}>{title}</H2>
        <Button
          aria-label={intl.get('close')}
          className={Classes.DIALOG_CLOSE_BUTTON}
          icon={<XIcon size={IconSize.STANDARD} />}
          onClick={onClose}
          variant="minimal"
        />
      </div>
      {children}
    </Dialog>
  );
}
