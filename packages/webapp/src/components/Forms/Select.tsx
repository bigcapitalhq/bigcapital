// @ts-nocheck
import { Button } from '@blueprintjs/core';
import {
  FormikSelect,
  Select,
  type SelectOptionProps,
} from '@blueprintjs-formik/select';
import clsx from 'classnames';
import { getIn, useFormikContext } from 'formik';
import React from 'react';
import styled from 'styled-components';
import { findSelectedItem, withExistingItemMatch } from './selectUtils';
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

/**
 * The select wrapper passes the selected item as Blueprint's controlled
 * `activeItem` (null when nothing is selected) without `onActiveItemChange`,
 * so the arrow keys can't move the highlight and Enter can't reach the
 * "Create" row. Leave the highlight to Blueprint and start it on the
 * selected item instead.
 */
function keyboardProps(props, selectedValue) {
  return {
    activeItem: props.activeItem,
    initialActiveItem:
      props.initialActiveItem ??
      findSelectedItem(props.items, props.valueAccessor, selectedValue),
    createNewItemFromQuery: withExistingItemMatch(
      props.createNewItemFromQuery,
      props.items,
      props.textAccessor,
    ),
  };
}

export function FSelect<T extends object = SelectOptionProps>(props) {
  const formik = useFormikContext();
  const selectedValue =
    props.selectedValue ?? getIn(formik?.values, props.name);

  return (
    <FormikSelect<T>
      input={selectInput(props)}
      fill
      {...props}
      {...keyboardProps(props, selectedValue)}
    />
  );
}

export function BPSelect<T extends object = SelectOptionProps>(props) {
  return (
    <Select<T>
      input={selectInput(props)}
      fill
      {...props}
      {...keyboardProps(props, props.selectedValue)}
    />
  );
}

export const SelectButton = styled(Button)`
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
  padding-right: 30px;

  &.${NS}-small {
    padding-right: 24px;
  }
  &:not(.is-selected):not([class*='${NS}-intent-']):not(.${NS}-minimal) {
    color: #8f99a8;
  }
  &:after {
    content: '';
    display: inline-block;
    width: 0;
    height: 0;
    border-left: 4px solid transparent;
    border-right: 4px solid transparent;
    border-top: 5px solid var(--x-color-select-caret);

    position: absolute;
    right: 0;
    top: 50%;
    margin-top: -2px;
    margin-right: 12px;
    border-radius: 1px;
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
