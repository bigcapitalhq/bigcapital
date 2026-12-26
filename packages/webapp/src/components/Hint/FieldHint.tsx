// @ts-nocheck
import { Position, Tooltip, TooltipProps } from '@blueprintjs/core';
import { CircleInfoIcon } from '@blueprintjs/icons/next';
import React from 'react';
import '@/style/components/Hint.scss';

interface HintProps {
  content?: string | React.ReactNode;
  position?: Position;
  icon?: React.ReactElement;
  iconSize?: number;
  tooltipProps?: Partial<TooltipProps>;
}

/**
 * Field hint.
 */
export function FieldHint({
  content,
  position,
  icon,
  iconSize = 12,
  tooltipProps,
}: HintProps) {
  return (
    <span className="hint">
      <Tooltip content={content} position={position} {...tooltipProps}>
        {icon ?? <CircleInfoIcon size={iconSize} />}
      </Tooltip>
    </span>
  );
}

export const Hint = FieldHint;
