import {
  Alert,
  Button,
  Callout,
  HTMLTable,
  InputGroup,
  Menu,
  MenuItem,
  NonIdealState,
  Popover,
  Spinner,
} from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { Link } from 'react-router-dom';
import { reportLink } from './configuration';
import { ReportDialog } from './ReportDialog';
import { useChangeReport, useCustomReports } from './useCustomReports';
import type { SavedReport } from './configuration';
import type { FinancialSection } from '../FilterFinancialReports';

/** List saved configurations whose base reports are enabled for this organization. */
export function CustomReportsList({
  sections,
}: {
  sections: FinancialSection[];
}) {
  const { data, isPending, isError } = useCustomReports();
  const change = useChangeReport();
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<{
    report: SavedReport;
    action: 'edit' | 'duplicate' | 'delete';
  }>();
  /** Clear the selected report after closing a dialog. */
  function close() {
    setSelection(undefined);
    change.reset();
  }
  /** Delete after confirmation and preserve the dialog on failure. */
  function remove() {
    if (selection)
      change.mutate({ remove: selection.report.id }, { onSuccess: close });
  }
  if (isPending) return <Spinner />;
  if (isError)
    return <Callout intent="danger">{intl.get('customReport.error')}</Callout>;
  const titles = new Map<string, React.ReactNode>();
  for (const section of sections)
    for (const item of section.reports) titles.set(item.link, item.title);
  const results = data.filter(
    /** Search the user-facing metadata after applying feature gates. */
    (report) =>
      titles.has('/financial-reports/' + report.reportType) &&
      [report.name, report.description, report.ownerName]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="custom-reports">
      <InputGroup
        leftIcon="search"
        type="search"
        placeholder={intl.get('search')}
        value={search}
        onChange={
          /** Filter the directory without issuing another request. */
          (event) => setSearch(event.target.value)
        }
      />
      {!results.length ? (
        <NonIdealState
          title={intl.get(
            search ? 'customReport.noMatches' : 'customReport.empty',
          )}
          description={!search && intl.get('customReport.hint')}
        />
      ) : (
        <HTMLTable interactive striped style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>{intl.get('name')}</th>
              <th>{intl.get('customReport.base')}</th>
              <th>{intl.get('customReport.creator')}</th>
              <th>{intl.get('customReport.visibility')}</th>
              <th>{intl.get('customReport.modified')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {results.map(
              /** Keep view and copy available to read-only recipients. */
              (report) => (
                <tr key={report.id}>
                  <td>
                    <Link to={reportLink(report)}>{report.name}</Link>
                    <div>{report.description}</div>
                  </td>
                  <td>
                    {titles.get('/financial-reports/' + report.reportType)}
                  </td>
                  <td>{report.ownerName}</td>
                  <td>{intl.get('customReport.' + report.visibility)}</td>
                  <td>{new Date(report.updatedAt).toLocaleDateString()}</td>
                  <td>
                    <Popover
                      placement="bottom-end"
                      content={
                        <Menu>
                          <MenuItem
                            text={intl.get('customReport.open')}
                            href={reportLink(report)}
                          />
                          {report.canEdit && (
                            <MenuItem
                              text={intl.get('customReport.edit')}
                              onClick={
                                /** Edit metadata without replacing the settings. */
                                () => setSelection({ report, action: 'edit' })
                              }
                            />
                          )}
                          <MenuItem
                            text={intl.get('duplicate')}
                            onClick={
                              /** Start a private copy with the original settings. */
                              () =>
                                setSelection({ report, action: 'duplicate' })
                            }
                          />
                          {report.canEdit && (
                            <MenuItem
                              intent="danger"
                              text={intl.get('delete')}
                              onClick={
                                /** Require confirmation before removing a report. */
                                () => setSelection({ report, action: 'delete' })
                              }
                            />
                          )}
                        </Menu>
                      }
                    >
                      <Button
                        minimal
                        icon="more"
                        aria-label={intl.get('customReport.actions', {
                          name: report.name,
                        })}
                      />
                    </Popover>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </HTMLTable>
      )}
      {selection &&
        (selection.action === 'delete' ? (
          <Alert
            isOpen
            intent="danger"
            confirmButtonText={intl.get('delete')}
            cancelButtonText={intl.get('cancel')}
            onConfirm={remove}
            onCancel={close}
            loading={change.isPending}
          >
            <p>
              {intl.get('customReport.confirm', {
                name: selection.report.name,
              })}
            </p>
            {change.isError && (
              <Callout intent="danger">
                {intl.get('customReport.error')}
              </Callout>
            )}
          </Alert>
        ) : (
          <ReportDialog
            source={selection.report}
            existing={
              selection.action === 'edit' ? selection.report : undefined
            }
            duplicate={
              selection.action === 'duplicate' ? selection.report : undefined
            }
            onClose={close}
          />
        ))}
    </div>
  );
}
