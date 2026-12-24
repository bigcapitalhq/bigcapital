import { Tabs, Tab, Button, Intent } from '@blueprintjs/core';
import { Form, FormikHelpers } from 'formik';
import * as FF from 'fp-ts/function';
import moment from 'moment';
import React from 'react';
import styled from 'styled-components';
import { ReportFilterForm } from '../ReportFilterForm';
import { PurchasesByItemsGeneralPanel } from './PurchasesByItemsGeneralPanel';
import {
  getDefaultPurchasesByItemsQuery,
  getPurchasesByItemsQuerySchema,
} from './utils';
import { withPurchasesByItems } from './withPurchasesByItems';
import {
  withPurchasesByItemsActions,
  WithPurchasesByItemsActionsProps,
} from './withPurchasesByItemsActions';
import { FormattedMessage as T } from '@/components';
import { NS } from '@/constants/classes';
import { FinancialStatementHeader } from '@/containers/FinancialStatements/FinancialStatementHeader';
import { transformToForm } from '@/utils';

interface PurchasesByItemsFormValues {
  fromDate: Date;
  toDate: Date;
  filterByOption: string;
  itemsIds: string[];
  numberFormat?: Record<string, unknown>;
  [key: string]: unknown;
}

interface PurchasesByItemsHeaderOwnProps {
  pageFilter: Record<string, unknown>;
  onSubmitFilter: (filter: Record<string, unknown>) => void;
}

type PurchasesByItemsHeaderProps = PurchasesByItemsHeaderOwnProps & {
  purchasesByItemsDrawerFilter: boolean;
} & Pick<
    WithPurchasesByItemsActionsProps,
    'togglePurchasesByItemsFilterDrawer'
  >;

/**
 * Purchases by items header.
 */
function PurchasesByItemsHeaderInner({
  // #ownProps
  pageFilter,
  onSubmitFilter,

  // #withPurchasesByItems
  purchasesByItemsDrawerFilter,

  // #withPurchasesByItemsActions
  togglePurchasesByItemsFilterDrawer,
}: PurchasesByItemsHeaderProps) {
  // Form validation schema.
  const validationSchema = getPurchasesByItemsQuerySchema();

  const defaultQuery = getDefaultPurchasesByItemsQuery();

  // Initial form values.
  const initialValues = transformToForm(
    {
      ...defaultQuery,
      ...pageFilter,
      fromDate: moment(pageFilter.fromDate as string).toDate(),
      toDate: moment(pageFilter.toDate as string).toDate(),
    },
    defaultQuery,
  ) as PurchasesByItemsFormValues;

  // Handle form submit.
  const handleSubmit = (
    values: PurchasesByItemsFormValues,
    { setSubmitting }: FormikHelpers<PurchasesByItemsFormValues>,
  ) => {
    onSubmitFilter(values);
    setSubmitting(false);
    togglePurchasesByItemsFilterDrawer(false);
  };
  // Handle drawer close & cancel action.
  const handleDrawerClose = () => {
    togglePurchasesByItemsFilterDrawer(false);
  };

  return (
    <PurchasesByItemsDrawerHeader
      isOpen={purchasesByItemsDrawerFilter}
      drawerProps={{ onClose: handleDrawerClose }}
    >
      <ReportFilterForm
        initialValues={initialValues}
        validationSchema={validationSchema}
        onSubmit={handleSubmit}
      >
        <Form>
          <Tabs animate={true} vertical={true} renderActiveTabPanelOnly={true}>
            <Tab
              id="general"
              title={<T id={'general'} />}
              panel={<PurchasesByItemsGeneralPanel />}
            />
          </Tabs>
          <div className="financial-header-drawer__footer">
            <Button className={'mr1'} intent={Intent.PRIMARY} type={'submit'}>
              <T id={'calculate_report'} />
            </Button>
            <Button onClick={handleDrawerClose} minimal={true}>
              <T id={'cancel'} />
            </Button>
          </div>
        </Form>
      </ReportFilterForm>
    </PurchasesByItemsDrawerHeader>
  );
}

export const PurchasesByItemsHeader = FF.pipe(
  PurchasesByItemsHeaderInner,
  withPurchasesByItemsActions,
  withPurchasesByItems(({ purchasesByItemsDrawerFilter }) => ({
    purchasesByItemsDrawerFilter,
  })),
);

const PurchasesByItemsDrawerHeader = styled(FinancialStatementHeader)`
  .${NS}-drawer {
    max-height: 450px;
  }
`;
