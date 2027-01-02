import {
  Button,
  Menu,
  MenuItem,
  NavbarDivider,
  Popover,
  Tag,
} from '@blueprintjs/core';
import { isEqual } from 'lodash';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { useLocation } from 'react-router-dom';
import { captureSettings, reportLink } from './configuration';
import { ReportDialog } from './ReportDialog';
import { useChangeReport, useCustomReports } from './useCustomReports';
import type { NewReport, SavedReport } from './configuration';
import { useDashboardPageTitle } from '@/hooks/state';

/** Reinitialize the report's URL-backed filter state when switching saved configurations. */
function reopen(report: SavedReport) {
  window.location.replace(reportLink(report));
}

/** Show save controls using the same applied query as the report and its exports. */
export function CustomReportActions({ settings }: { settings: object }) {
  const { pathname, search } = useLocation();
  const reportType = pathname
    .split('/')
    .filter(Boolean)
    .pop() as NewReport['reportType'];
  const id = Number(new URLSearchParams(search).get('customReportId'));
  const { data, isError } = useCustomReports(id);
  const change = useChangeReport();
  const [open, setOpen] = useState(false);
  const configuration = captureSettings(settings, search);
  const current = data?.[0];
  const active = current?.reportType === reportType ? current : undefined;
  const setTitle = useDashboardPageTitle();
  /** Display the saved name while retaining the standard report route. */
  function showTitle() {
    if (active) setTitle(active.name);
  }
  useEffect(showTitle, [active, setTitle]);
  const dirty = active && !isEqual(active.configuration, configuration);
  /** Open the naming dialog for a new private copy. */
  function saveAs() {
    setOpen(true);
  }
  /** Close the dialog without discarding applied filters. */
  function close() {
    setOpen(false);
  }
  /** Persist the current settings while preserving name and visibility. */
  function save() {
    if (active?.canEdit)
      change.mutate({ id: active.id, update: { configuration } });
  }
  return (
    <>
      <NavbarDivider />
      {active ? (
        <Popover
          placement="bottom-start"
          content={
            <Menu>
              {active.canEdit && (
                <MenuItem
                  text={intl.get('save_changes')}
                  disabled={!dirty || change.isPending}
                  onClick={save}
                />
              )}
              <MenuItem text={intl.get('customReport.new')} onClick={saveAs} />
              <MenuItem
                text={intl.get('customReport.reset')}
                disabled={!dirty}
                onClick={
                  /** Restore saved settings and discard pending filter changes. */
                  () => reopen(active)
                }
              />
            </Menu>
          }
        >
          <Button minimal endIcon="caret-down" title={active.name}>
            <span className="custom-report-name">{active.name}</span>
            {dirty && (
              <Tag minimal intent="warning">
                {intl.get('customReport.unsaved')}
              </Tag>
            )}
          </Button>
        </Popover>
      ) : (
        <Button
          minimal
          icon="floppy-disk"
          text={intl.get('customReport.save')}
          onClick={saveAs}
        />
      )}
      {active?.hasMissingFilters && (
        <Tag intent="warning">{intl.get('customReport.missing')}</Tag>
      )}
      {(isError || change.isError) && (
        <Tag intent="danger">{intl.get('customReport.error')}</Tag>
      )}
      {open && (
        <ReportDialog
          source={{ reportType, configuration }}
          duplicate={active}
          onClose={close}
          onSaved={reopen}
        />
      )}
    </>
  );
}
