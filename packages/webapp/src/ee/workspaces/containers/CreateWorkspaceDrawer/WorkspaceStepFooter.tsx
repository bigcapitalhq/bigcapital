import { x } from '@xstyled/emotion';
import type { ReactNode } from 'react';

export function WorkspaceStepFooter({ children }: { children: ReactNode }) {
  return (
    <x.footer
      flexShrink={0}
      borderTop="1px solid var(--color-card-border)"
      py="12px"
    >
      <x.div
        display="flex"
        justifyContent="flex-end"
        gap="10px"
        w="100%"
        maxWidth="600px"
        mx="auto"
        px="25px"
      >
        {children}
      </x.div>
    </x.footer>
  );
}
