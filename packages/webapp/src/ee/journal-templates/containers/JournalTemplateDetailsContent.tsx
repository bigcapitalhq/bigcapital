import { Button, Callout, Intent, NavbarGroup, Tag } from '@blueprintjs/core';
import { sumBy } from 'lodash';
import intl from 'react-intl-universal';
import { JournalTemplateEntriesTable } from './JournalTemplateEntriesTable';
import {
  getJournalTemplateReportingLabel,
  getJournalTemplateTypeLabel,
} from './journalTemplateLabels';
import {
  useJournalTemplateActions,
  type JournalTemplateActionsProps,
} from './useJournalTemplateActions';
import type { ManualJournalTemplate } from '@bigcapital/sdk-ts';
import {
  CommercialDocBox,
  CommercialDocHeader,
  CommercialDocTopHeader,
  DetailItem,
  DetailsMenu,
  DrawerActionsBar,
  DrawerBody,
  DrawerHeaderContent,
  DrawerLoading,
} from '@/components';
import { useManualJournalTemplate } from '@/ee/journal-templates/hooks/query/queries';

interface JournalTemplateDetailsContentProps {
  templateId: number;
  onDelete: JournalTemplateActionsProps['onDelete'];
}

export function JournalTemplateDetailsContent({
  templateId,
  onDelete,
}: JournalTemplateDetailsContentProps) {
  const { data, isLoading, isError } = useManualJournalTemplate(templateId);
  const template = isError ? undefined : data;

  return (
    <>
      <DrawerHeaderContent
        title={template?.name ?? intl.get('journal_template.title')}
      />
      <DrawerBody>
        <DrawerLoading loading={isLoading}>
          {template ? (
            <>
              <JournalTemplateDetailsActions
                template={template}
                onDelete={onDelete}
              />
              <CommercialDocBox>
                <JournalTemplateDetailsHeader template={template} />
                <JournalTemplateEntriesTable template={template} />
              </CommercialDocBox>
            </>
          ) : (
            <Callout intent={Intent.DANGER}>
              {intl.get('journal_template.load_error')}
            </Callout>
          )}
        </DrawerLoading>
      </DrawerBody>
    </>
  );
}

function JournalTemplateDetailsActions(props: JournalTemplateActionsProps) {
  const actions = useJournalTemplateActions(props);

  if (actions.length === 0) return null;

  return (
    <DrawerActionsBar>
      <NavbarGroup>
        {actions.map(({ permission, ...action }) => (
          <Button key={permission} minimal {...action} />
        ))}
      </NavbarGroup>
    </DrawerActionsBar>
  );
}

function JournalTemplateDetailsHeader({
  template,
}: {
  template: ManualJournalTemplate;
}) {
  const { basis, currencyCode, description, enterAmount, entries, reference } =
    template;
  const total = sumBy(entries, (entry) =>
    entry.side === 'debit' ? (entry.amount ?? 0) : 0,
  );
  const formattedTotal = enterAmount
    ? new Intl.NumberFormat(intl.getInitOptions().currentLocale, {
        style: 'currency',
        currency: currencyCode,
        maximumFractionDigits: 3,
      }).format(total)
    : undefined;

  return (
    <CommercialDocHeader>
      <CommercialDocTopHeader>
        <DetailsMenu>
          {formattedTotal && (
            <DetailItem label={intl.get('total')}>
              <h3 className="big-number">{formattedTotal}</h3>
            </DetailItem>
          )}
          <DetailItem label={intl.get('type')}>
            <Tag round minimal>
              {getJournalTemplateTypeLabel(enterAmount)}
            </Tag>
          </DetailItem>
        </DetailsMenu>
      </CommercialDocTopHeader>
      <DetailsMenu direction="horizantal" minLabelSize="180px">
        <DetailItem label={intl.get('journal_template.reporting_method')}>
          {getJournalTemplateReportingLabel(basis)}
        </DetailItem>
        <DetailItem label={intl.get('reference_no')}>
          {reference || '—'}
        </DetailItem>
        <DetailItem label={intl.get('currency')}>{currencyCode}</DetailItem>
        <DetailItem label={intl.get('notes')} multiline>
          <span style={{ overflowWrap: 'anywhere', textTransform: 'none' }}>
            {description}
          </span>
        </DetailItem>
      </DetailsMenu>
    </CommercialDocHeader>
  );
}
