import {
  Alignment,
  Button,
  Classes,
  NavbarDivider,
  NavbarGroup,
} from '@blueprintjs/core';
import { ArrowsCwIcon, PlusIcon } from '@blueprintjs/icons/next';
import { useQueryClient } from '@tanstack/react-query';
import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useRecurringInvoicesListContext } from './RecurringInvoicesListProvider';
import { withRecurringInvoicesActions } from './withRecurringInvoicesActions';
import type { WithRecurringInvoiceActionsProps } from './withRecurringInvoicesActions';
import {
  AdvancedFilterPopover,
  Can,
  DashboardActionViewsList,
  DashboardActionsBar,
  DashboardSearchButton,
  DashboardFilterButton,
  FormattedMessage as T,
} from '@/components';
import {
  AbilitySubject,
  RecurringInvoiceAction,
} from '@/constants/abilityOption';
import { recurringInvoicesKeys } from '@/hooks/query';

interface RecurringInvoicesActionsBarProps
  extends WithRecurringInvoiceActionsProps {
  searchKeyword?: string;
  recurringInvoicesFilterRoles: any[];
}

function RecurringInvoicesActionsBarInner({
  searchKeyword = '',
  setRecurringInvoicesTableState,
  recurringInvoicesFilterRoles,
}: RecurringInvoicesActionsBarProps) {
  const history = useHistory();
  const queryClient = useQueryClient();
  const { recurringInvoicesViews, fields, isRecurringInvoicesFetching } =
    useRecurringInvoicesListContext();

  const handleTabChange = (view: { slug?: string } | null) => {
    setRecurringInvoicesTableState({ viewSlug: view ? view.slug : null });
  };

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <DashboardActionViewsList
          resourceName={'recurring_invoices'}
          allMenuItem={true}
          allMenuItemText={<T id={'all'} />}
          views={recurringInvoicesViews}
          onChange={handleTabChange}
        />
        <NavbarDivider />
        <Can
          I={RecurringInvoiceAction.Create}
          a={AbilitySubject.RecurringInvoice}
        >
          <Button
            className={Classes.MINIMAL}
            icon={<PlusIcon />}
            text={<T id={'new_recurring_invoice'} />}
            onClick={() => history.push('/recurring-invoices/new')}
          />
        </Can>
        <AdvancedFilterPopover
          advancedFilterProps={{
            conditions: recurringInvoicesFilterRoles,
            defaultFieldKey: 'profile_name',
            fields,
            onFilterChange: (filterConditions: any) => {
              setRecurringInvoicesTableState({
                filterRoles: filterConditions,
              });
            },
          }}
        >
          <DashboardFilterButton
            conditionsCount={recurringInvoicesFilterRoles.length}
          />
        </AdvancedFilterPopover>
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) =>
            setRecurringInvoicesTableState({ searchKeyword })
          }
          isLoading={isRecurringInvoicesFetching}
        />
        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<ArrowsCwIcon size={14} />}
          aria-label={intl.get('refresh')}
          onClick={() =>
            queryClient.invalidateQueries({
              queryKey: recurringInvoicesKeys.all(),
            })
          }
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const RecurringInvoicesActionsBar = FF.pipe(
  RecurringInvoicesActionsBarInner,
  withRecurringInvoicesActions,
);
