import {
  Alert,
  Alignment,
  Button,
  Callout,
  Intent,
  NavbarGroup,
} from '@blueprintjs/core';
import { ArrowsCwIcon, PlusIcon, TrashIcon } from '@blueprintjs/icons/next';
import { useCallback, useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { JournalTemplateDetailsDrawer } from './JournalTemplateDetailsDrawer';
import { JournalTemplatesTable } from './JournalTemplatesTable';
import type { ManualJournalTemplateList } from '@bigcapital/sdk-ts';
import {
  AppToaster,
  Can,
  DashboardActionsBar,
  DashboardInsider,
  DashboardPageContent,
} from '@/components';
import { AbilitySubject, ManualJournalAction } from '@/constants/abilityOption';
import { DRAWERS } from '@/constants/drawers';
import {
  useBulkDeleteManualJournalTemplates,
  useDeleteManualJournalTemplate,
  useManualJournalTemplates,
} from '@/ee/journal-templates/hooks/query/queries';
import { useDrawerActions } from '@/hooks/state/dashboard';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

type JournalTemplateRow = ManualJournalTemplateList[number];

type TemplateDeleteTarget =
  | { kind: 'single'; template: JournalTemplateRow }
  | { kind: 'bulk'; ids: number[] };

export function JournalTemplatesPage() {
  const history = useHistory();
  const { closeDrawer } = useDrawerActions();
  const templates = useManualJournalTemplates();
  const ability = useAbilityContext();
  const canDelete = ability.can(
    ManualJournalAction.Delete,
    AbilitySubject.ManualJournal,
  );
  const deleteTemplate = useDeleteManualJournalTemplate();
  const bulkDeleteTemplates = useBulkDeleteManualJournalTemplates();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<TemplateDeleteTarget>();
  const deleting = deleteTemplate.isPending || bulkDeleteTemplates.isPending;
  const selectedTemplateIds = useMemo(() => {
    if (selectedIds.length === 0) return selectedIds;

    const availableIds = new Set(templates.data?.map(({ id }) => id));
    return selectedIds.filter((id) => availableIds.has(id));
  }, [selectedIds, templates.data]);

  const handleRequestDelete = useCallback((template: JournalTemplateRow) => {
    setDeleteTarget({ kind: 'single', template });
  }, []);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete || deleting) return;

    const isBulk = deleteTarget.kind === 'bulk';

    try {
      if (isBulk) {
        await bulkDeleteTemplates.mutateAsync(deleteTarget.ids);
      } else {
        await deleteTemplate.mutateAsync(deleteTarget.template.id);
      }
      const deletedIds = new Set(
        isBulk ? deleteTarget.ids : [deleteTarget.template.id],
      );
      setSelectedIds((ids) => ids.filter((id) => !deletedIds.has(id)));
      setDeleteTarget(undefined);
      closeDrawer(DRAWERS.JOURNAL_TEMPLATE_DETAILS);
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: intl.get(
          isBulk ? 'journal_template.bulk_deleted' : 'journal_template.deleted',
        ),
      });
    } catch {
      AppToaster.show({
        intent: Intent.DANGER,
        message: intl.get(
          isBulk
            ? 'journal_template.bulk_delete_error'
            : 'journal_template.delete_error',
        ),
      });
    }
  };

  return (
    <DashboardInsider name="journal-templates">
      <DashboardActionsBar>
        <NavbarGroup>
          {canDelete && !templates.isError && selectedTemplateIds.length > 0 ? (
            <Button
              minimal
              icon={<TrashIcon />}
              intent={Intent.DANGER}
              text={intl.get('delete')}
              onClick={() =>
                setDeleteTarget({ kind: 'bulk', ids: selectedTemplateIds })
              }
              disabled={deleting}
            />
          ) : (
            <Can
              I={ManualJournalAction.Create}
              a={AbilitySubject.ManualJournal}
            >
              <Button
                minimal
                icon={<PlusIcon />}
                text={intl.get('journal_template.new')}
                onClick={() => history.push('/manual-journals/templates/new')}
              />
            </Can>
          )}
        </NavbarGroup>
        <NavbarGroup align={Alignment.RIGHT}>
          <Button
            minimal
            icon={<ArrowsCwIcon />}
            aria-label={intl.get('refresh')}
            onClick={() => void templates.refetch()}
          />
        </NavbarGroup>
      </DashboardActionsBar>

      <DashboardPageContent>
        {templates.isError ? (
          <Callout intent={Intent.DANGER}>
            {intl.get('journal_template.list_error')}
          </Callout>
        ) : (
          <JournalTemplatesTable
            data={templates.data}
            loading={templates.isLoading}
            fetching={templates.isFetching}
            selectedIds={canDelete ? selectedTemplateIds : undefined}
            onSelectedIdsChange={setSelectedIds}
            onDelete={handleRequestDelete}
          />
        )}
      </DashboardPageContent>

      <JournalTemplateDetailsDrawer
        name={DRAWERS.JOURNAL_TEMPLATE_DETAILS}
        onDelete={handleRequestDelete}
      />
      <Alert
        isOpen={canDelete && !!deleteTarget}
        intent={Intent.DANGER}
        icon={<TrashIcon />}
        loading={deleting}
        confirmButtonText={intl.get('delete')}
        cancelButtonText={intl.get('cancel')}
        onCancel={() => setDeleteTarget(undefined)}
        onConfirm={() => void handleConfirmDelete()}
      >
        {deleteTarget &&
          (deleteTarget.kind === 'bulk'
            ? intl.get('journal_template.bulk_delete_confirm', {
                count: deleteTarget.ids.length,
              })
            : intl.get('journal_template.delete_confirm', {
                name: deleteTarget.template.name,
              }))}
      </Alert>
    </DashboardInsider>
  );
}
