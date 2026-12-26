import {
  CaretDownIcon,
  CaretRightIcon,
  CaretUpIcon,
} from '@blueprintjs/icons/next';
import classNames from 'classnames';
import React, { useContext } from 'react';
import { ScrollSyncPane } from 'react-scroll-sync';
import TableContext from './TableContext';
import type { ColumnInstance, HeaderGroup } from 'react-table';
import { If, MaterialProgressBar } from '@/components';

interface TableHeaderCellProps {
  column: ColumnInstance<any>;
  index: number;
}

function TableHeaderCell({ column, index }: TableHeaderCellProps) {
  const {
    table: { getToggleAllRowsExpandedProps, isAllRowsExpanded },
    props: { expandable, expandToggleColumn },
  } = useContext(TableContext);

  return (
    <div
      {...column.getHeaderProps({
        className: classNames(column.className || '', 'th', {
          [`align-${column.align}`]: column.align,
        }),
      })}
    >
      <If condition={!!expandable && index + 1 === expandToggleColumn}>
        <span {...getToggleAllRowsExpandedProps()} className="expand-toggle">
          {isAllRowsExpanded ? (
            <CaretDownIcon className="expand-arrow" />
          ) : (
            <CaretRightIcon className="expand-arrow" />
          )}
        </span>
      </If>

      <div
        {...column.getSortByToggleProps()}
        className={classNames('cell-inner', {
          'text-overview': column.textOverview,
        })}
      >
        {column.render('Header')}

        <If condition={column.isSorted}>
          {column.isSortedDesc ? (
            <CaretDownIcon className="sort-icon" />
          ) : (
            <CaretUpIcon className="sort-icon" />
          )}
        </If>
      </div>

      {column.canResize && (
        <div
          {...column.getResizerProps()}
          className={`resizer ${column.isResizing ? 'isResizing' : ''}`}
        >
          <div className="inner-resizer" />
        </div>
      )}
    </div>
  );
}

interface TableHeaderGroupProps {
  headerGroup: HeaderGroup<any>;
}

function TableHeaderGroup({ headerGroup }: TableHeaderGroupProps) {
  return (
    <div {...headerGroup.getHeaderGroupProps()} className="tr">
      {headerGroup.headers.map((column, index) => (
        <TableHeaderCell key={index} column={column} index={index} />
      ))}
    </div>
  );
}

export default function TableHeader() {
  const {
    table: { headerGroups },
    props: {
      TableHeaderSkeletonRenderer,
      headerLoading,
      progressBarLoading,
      hideTableHeader,
    },
  } = useContext(TableContext);

  if (hideTableHeader) {
    return null;
  }

  if (headerLoading && TableHeaderSkeletonRenderer) {
    return <TableHeaderSkeletonRenderer />;
  }
  return (
    <ScrollSyncPane>
      <div className="thead">
        <div className={'thead-inner'}>
          {headerGroups.map((headerGroup, index) => (
            <TableHeaderGroup key={index} headerGroup={headerGroup} />
          ))}
          <If condition={!!progressBarLoading}>
            <MaterialProgressBar />
          </If>
        </div>
      </div>
    </ScrollSyncPane>
  );
}
