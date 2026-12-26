import React from 'react';
import styled from 'styled-components';
import { DataTable } from './DataTable';
import type { DataTableProps } from './types';
import { NS } from '@/constants/classes';

interface DataTableEditableProps extends DataTableProps {
  totalRow?: boolean;
  actions?: React.ReactNode;
  name?: string;
}

export function DataTableEditable({
  totalRow = false,
  actions,
  name,
  ...tableProps
}: DataTableEditableProps) {
  return (
    <DatatableEditableRoot>
      <DataTable {...tableProps} />
    </DatatableEditableRoot>
  );
}

const DatatableEditableRoot = styled.div`
  --x-table-background: #fff;
  --x-table-border: #d2dce2;
  --x-table-head-border: #d2dce2;
  --x-table-head-background: #f2f3fb;
  --x-table-head-text: #415060;
  --x-color-table-body-input-text: #222;
  --x-color-table-cell-border: #d8d8d8;

  .${NS}-dark & {
    --x-table-background: var(--color-dark-gray1);
    --x-table-border: rgba(255, 255, 255, 0.1);
    --x-table-head-background: var(--color-dark-gray2);
    --x-table-head-border: rgba(255, 255, 255, 0.1);
    --x-table-head-text: rgba(--color-light-gray1);
    --x-color-table-body-input-text: var(--color-light-gray2);
    --x-color-table-cell-border: rgba(255, 255, 255, 0.1);
  }

  .${NS}-form-group {
    margin-bottom: 0;
  }
  .table {
    border: 1px solid var(--x-table-border);
    background-color: var(--x-table-background);
    border-radius: 5px;

    .th,
    .td {
      border-left: 1px solid var(--x-table-border);

      &:first-of-type {
        border-left: 0;
      }
    }
    .thead {
      .tr .th {
        padding: 9px 14px;
        background-color: var(--x-table-head-background);
        font-size: 13px;
        color: var(--x-table-head-text);
        border-bottom: 1px solid var(--x-table-head-border);

        &,
        .inner-resizer {
          border-left-color: transparent;
        }
      }
    }
    .tbody {
      .tr .td {
        border-bottom: 0;
        border-bottom: 1px solid var(--x-color-table-cell-border);
        min-height: 38px;
        padding: 4px 14px;

        &.td-field-type,
        &.td-button-type {
          padding: 2px;
        }
      }
      .tr:last-of-type .td {
        border-bottom: 0;
      }
      .tr {
        &:hover .td,
        .${NS}-input {
          background-color: transparent;
        }
        .${NS}-form-group:not(.${NS}-intent-danger)
          .${NS}-input,
          .form-group--select-list
          .${NS}-button {
          border-color: transparent;
          box-shadow: 0 0 0;
          color: var(--x-color-table-body-input-text);
          border-radius: 3px;
          text-align: inherit;
        }
        .${NS}-form-group:not(.${NS}-intent-danger) .${NS}-input {
          border-radius: 2px;
          padding-left: 14px;
          padding-right: 14px;

          &:focus {
            box-shadow: 0 0 0 2px #116cd0;
          }
        }
        .form-group--select-list .${NS}-button {
          padding-left: 6px;
          padding-right: 6px;

          > .${NS}-icon-caret-down {
            display: none;
          }
        }
        .form-group--select-list,
        .${NS}-form-group {
          &.${NS}-intent-danger {
            .${NS}-button:not(.${NS}-minimal),
            .${NS}-input {
              border-color: #f7b6b6;
            }
          }
        }
        .td.actions {
          .${NS}-button {
            color: #80858f;
          }
        }
      }
    }
  }
`;
