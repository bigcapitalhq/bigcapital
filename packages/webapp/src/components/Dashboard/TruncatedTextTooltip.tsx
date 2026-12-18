import { Position, Tooltip } from '@blueprintjs/core';
import React from 'react';

interface TruncatedTextTooltipProps {
  text?: string | null;
  position?: Position;
}

/**
 * Renders single-line truncated text inline with the full text in a hover tooltip.
 */
export function TruncatedTextTooltip({
  text,
  position = Position.TOP,
}: TruncatedTextTooltipProps) {
  if (!text) {
    return null;
  }

  return (
    <Tooltip
      content={text}
      position={position}
      hoverOpenDelay={250}
      fill
      targetProps={{ style: { minWidth: 0, maxWidth: '100%' } }}
    >
      <span className="dashboard-truncated-text">{text}</span>
    </Tooltip>
  );
}
