import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import {
  Button,
  Classes,
  Menu,
  MenuItem,
  Popover,
  Tag,
} from '@blueprintjs/core';
import { DotsThreeIcon, FileLinesIcon } from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import { useCallback, useMemo } from 'react';
import intl from 'react-intl-universal';
import {
  getJournalTemplateReportingLabel,
  getJournalTemplateTypeLabel,
} from './journalTemplateLabels';
import {
  useJournalTemplateActions,
  type JournalTemplateActionsProps,
} from './useJournalTemplateActions';
import type { ManualJournalTemplateList } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import {
  DashboardContentTable,
  EmptyStatus,
  MaterialProgressBar,
} from '@/components';
import {
  getDashboardTableProps,
  getRowId,
  onCellDetailClick,
  TABLE_LOADING_OPTIONS,
  useTableRowSelection,
} from '@/components/Datatable/blueprintTable';
import { DRAWERS } from '@/constants/drawers';
import { isSmallTableSize } from '@/constants/tables';
import { useMemorizedColumnsWidths } from '@/hooks';
import { openDrawer } from '@/store/dashboard/dashboard.actions';
import { useAppDispatch } from '@/store/hooks';

type JournalTemplateRow = ManualJournalTemplateList[number];

const EMPTY_TEMPLATES: ManualJournalTemplateList = [];
const EMPTY_SELECTED_IDS: number[] = [];
const column = createColumnHelper<BP_TableFeatures, JournalTemplateRow>();

interface JournalTemplateActionsMenuProps extends JournalTemplateActionsProps {
  onViewDetails: (templateId: number) => void;
}

function JournalTemplateActionsMenu({
  onViewDetails,
  ...props
}: JournalTemplateActionsMenuProps) {
  const actions = useJournalTemplateActions(props);

  return (
    <Menu>
      <MenuItem
        icon={<FileLinesIcon />}
        text={intl.get('view_details')}
        onClick={() => onViewDetails(props.template.id)}
      />
      {actions.map(({ permission, ...action }) => (
        <MenuItem key={permission} {...action} />
      ))}
    </Menu>
  );
}

interface JournalTemplatesTableProps {
  data?: ManualJournalTemplateList;
  loading: boolean;
  fetching: boolean;
  selectedIds?: number[];
  onSelectedIdsChange: (ids: number[]) => void;
  onDelete: (template: JournalTemplateRow) => void;
}

export function JournalTemplatesTable({
  data = EMPTY_TEMPLATES,
  loading,
  fetching,
  selectedIds,
  onSelectedIdsChange,
  onDelete,
}: JournalTemplatesTableProps) {
  const dispatch = useAppDispatch();
  const handleViewDetails = useCallback(
    (templateId: number) => {
      dispatch(openDrawer(DRAWERS.JOURNAL_TEMPLATE_DETAILS, { templateId }));
    },
    [dispatch],
  );
  const [columnSizing, setColumnSizing] =
    useMemorizedColumnsWidths('journal-templates');
  const { rowSelection, onRowSelectionChange } = useTableRowSelection(
    selectedIds ?? EMPTY_SELECTED_IDS,
    onSelectedIdsChange,
  );

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor('name', {
          header: intl.get('journal_template.name'),
          size: 240,
        }),
        column.accessor(
          (template) => getJournalTemplateTypeLabel(template.enterAmount),
          {
            id: 'type',
            header: intl.get('type'),
            size: 160,
            cell: ({ getValue }) => (
              <Tag minimal round>
                {getValue()}
              </Tag>
            ),
          },
        ),
        column.accessor(
          (template) => getJournalTemplateReportingLabel(template.basis),
          {
            id: 'basis',
            header: intl.get('journal_template.reporting_method'),
            size: 180,
            meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
          },
        ),
        column.accessor('currencyCode', {
          header: intl.get('currency'),
          size: 110,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        }),
        column.display({
          id: 'actions',
          size: 52,
          enableResizing: false,
          meta: { textAlign: 'center' },
          cell: ({ row }) => (
            <Popover
              minimal
              placement="bottom-end"
              content={
                <JournalTemplateActionsMenu
                  template={row.original}
                  onDelete={onDelete}
                  onViewDetails={handleViewDetails}
                />
              }
            >
              <Button
                small
                minimal
                icon={<DotsThreeIcon />}
                aria-label={intl.get('journal_template.actions')}
              />
            </Popover>
          ),
        }),
      ]),
    [handleViewDetails, onDelete],
  );

  return (
    <DashboardContentTable>
      {fetching && !loading && <MaterialProgressBar />}
      <BlueprintTable
        columns={columns}
        data={data}
        getRowId={getRowId}
        enableRowHeader={false}
        {...getDashboardTableProps(isSmallTableSize())}
        enableSorting
        enableGhostCells
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
        showRowSelectionCheckboxes={selectedIds !== undefined}
        rowSelection={rowSelection}
        onRowSelectionChange={onRowSelectionChange}
        loadingOptions={loading ? TABLE_LOADING_OPTIONS : undefined}
        getCellProps={({ row, column }) => ({
          'data-journal-template-id': row.original.id,
          'data-testId':
            column.id === 'name' ? 'journal-template-row' : undefined,
          onClick:
            column.id === 'actions'
              ? undefined
              : onCellDetailClick(() => handleViewDetails(row.original.id)),
        })}
        enableBodyContextMenu={!fetching}
        bodyContextMenuRenderer={(context) => {
          const row = context.getTargetRow();
          return (
            row && (
              <JournalTemplateActionsMenu
                template={row.original}
                onDelete={onDelete}
                onViewDetails={handleViewDetails}
              />
            )
          );
        }}
      />
      {!loading && data.length === 0 && (
        <EmptyStatus
          title={intl.get('journal_template.empty')}
          description={intl.get('journal_template.empty_description')}
        />
      )}
    </DashboardContentTable>
  );
}
