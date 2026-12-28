// @ts-nocheck
import React from 'react';
import styled from 'styled-components';
import { NS } from '@/constants/classes';

/**
 * SMS Message preview.
 */
export function SMSMessagePreview({
  message,
  iconWidth = '265px',
  iconHeight = '287px',
  iconColor = '#adadad',
}) {
  return (
    <SMSMessagePreviewBase>
      <svg
        aria-hidden="true"
        width={iconWidth}
        height={iconHeight}
        fill={iconColor}
        viewBox="0 0 407.6681 375.3573"
      >
        <path
          d="M8.341,375.3573H399.3271v-.0015l-390.9861-.07ZM363.2382,0H44.43A44.4508,44.4508,0,0,0,0,44.371V375.284l8.341.0016V44.371A36.0651,36.0651,0,0,1,44.43,8.33H90.7089a4.6454,4.6454,0,0,1,4.6482,4.6423v1.9718a23.8588,23.8588,0,0,0,23.8742,23.843H288.9146a23.8586,23.8586,0,0,0,23.8741-23.843V12.972A4.6456,4.6456,0,0,1,317.4372,8.33h45.801A36.0651,36.0651,0,0,1,399.3271,44.371V375.3558l8.341.0015V44.371A44.4508,44.4508,0,0,0,363.2382,0Z"
          fillRule="evenodd"
        />
      </svg>
      <SMSMessageText>{message}</SMSMessageText>
    </SMSMessagePreviewBase>
  );
}

const SMSMessageText = styled.div`
  position: absolute;
  top: 60px;
  padding: 12px;
  color: #fff;
  border-radius: 12px;
  margin-left: 12px;
  margin-right: 12px;
  word-break: break-word;
  background: #2fa2e4;
  font-size: 13px;
  line-height: 1.6;
`;

const SMSMessagePreviewBase = styled.div`
  position: relative;
  width: 265px;
  margin: 0 auto;

  svg {
    fill: #adadad;
  }

  .${NS}-dark & svg {
    fill: var(--color-gray1);
  }
`;
