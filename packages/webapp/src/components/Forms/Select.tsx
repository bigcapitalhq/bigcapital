// @ts-nocheck
import { Button } from '@blueprintjs/core';
import { CaretDownIcon } from '@blueprintjs/icons/next';
import {
  FormikSelect,
  Select,
  type SelectOptionProps,
} from '@blueprintjs-formik/select';
import clsx from 'classnames';
import React from 'react';
import styled from 'styled-components';
import { NS } from '@/constants/classes';

function selectInput(props) {
  return ({ text }) => (
    <SelectButton
      text={text || props.placeholder || 'Select an item ...'}
      disabled={props.disabled || false}
      {...props.buttonProps}
      className={clsx({ 'is-selected': !!text }, props.className)}
    />
  );
}

export function FSelect<T extends object = SelectOptionProps>(props) {
  return <FormikSelect<T> input={selectInput(props)} fill {...props} />;
}

export function BPSelect<T extends object = SelectOptionProps>(props) {
  return <Select<T> input={selectInput(props)} fill {...props} />;
}

export const SelectButton = styled(Button).attrs({
  endIcon: <CaretDownIcon color="var(--x-color-select-caret)" />,
})`
  --x-color-select-background: #fff;
  --x-color-select-border: #ced4da;
  --x-color-select-caret: #8d8d8d;

  .${NS}-dark & {
    --x-color-select-background: rgba(17, 20, 24, 0.3);
    --x-color-select-border: rgba(255, 255, 255, 0.15);
    --x-color-select-caret: rgba(255, 255, 255, 0.25);
  }
  outline: none;
  box-shadow: 0 0 0 transparent;
  border: 1px solid var(--x-color-select-border);
  position: relative;
  padding-inline-end: 30px;

  &.${NS}-small {
    padding-inline-end: 24px;
  }
  &:not(.is-selected):not([class*='${NS}-intent-']):not(.${NS}-minimal) {
    color: #8f99a8;
  }
  > .${NS}-icon-caret-down {
    position: absolute;
    inset-inline-end: 8px;
    top: 50%;
    transform: translateY(-50%);
    pointer-events: none;
  }
  &:not([class*='${NS}-intent-']):not(.${NS}-disabled) {
    &,
    &:hover {
      background: var(--x-color-select-background);
    }
  }
  .${NS}-intent-danger & {
    border-color: #db3737;
  }
`;
