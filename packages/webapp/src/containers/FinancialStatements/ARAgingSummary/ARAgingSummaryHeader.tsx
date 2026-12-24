import { Tabs, Tab, Button, Intent } from '@blueprintjs/core';
import { Form } from 'formik';
import * as FF from 'fp-ts/function';
import moment from 'moment';
import React from 'react';
import styled from 'styled-components';
import { ReportFilterForm } from '../ReportFilterForm';
import { ARAgingSummaryHeaderDimensions } from './ARAgingSummaryHeaderDimensions';
import { ARAgingSummaryHeaderGeneral } from './ARAgingSummaryHeaderGeneral';
import {
  getARAgingSummaryQuerySchema,
  getDefaultARAgingSummaryQuery,
} from './common';
import { withARAgingSummary } from './withARAgingSummary';
import {
  withARAgingSummaryActions,
  WithARAgingSummaryActionsProps,
} from './withARAgingSummaryActions';
import type { FormikHelpers } from 'formik';
import { FormattedMessage as T } from '@/components';
import { Features } from '@/constants';
import { NS } from '@/constants/classes';
import { FinancialStatementHeader } from '@/containers/FinancialStatements/FinancialStatementHeader';
import { useFeatureCan } from '@/hooks/state';
import { transformToForm } from '@/utils';

type ARAgingSummaryFormValues = ReturnType<
  typeof getDefaultARAgingSummaryQuery
>;

interface ARAgingSummaryHeaderOwnProps {
  pageFilter: ARAgingSummaryFormValues;
  onSubmitFilter: (values: ARAgingSummaryFormValues) => void;
}

type ARAgingSummaryHeaderProps = ARAgingSummaryHeaderOwnProps & {
  isFilterDrawerOpen: boolean;
} & Pick<WithARAgingSummaryActionsProps, 'toggleARAgingSummaryFilterDrawer'>;

function ARAgingSummaryHeaderInner({
  pageFilter,
  onSubmitFilter,
  toggleARAgingSummaryFilterDrawer: toggleFilterDrawerDisplay,
  isFilterDrawerOpen,
}: ARAgingSummaryHeaderProps) {
  const validationSchema = getARAgingSummaryQuerySchema();
  const defaultValues = getDefaultARAgingSummaryQuery();

  const initialValues = transformToForm(
    {
      ...defaultValues,
      ...pageFilter,
      asDate: moment(pageFilter.asDate).toDate(),
    },
    defaultValues,
  ) as ARAgingSummaryFormValues;

  const handleSubmit = (
    values: ARAgingSummaryFormValues,
    { setSubmitting }: FormikHelpers<ARAgingSummaryFormValues>,
  ) => {
    onSubmitFilter(values);
    toggleFilterDrawerDisplay(false);
    setSubmitting(false);
  };

  const handleCancelClick = () => {
    toggleFilterDrawerDisplay(false);
  };

  const handleDrawerClose = () => {
    toggleFilterDrawerDisplay(false);
  };

  const { featureCan } = useFeatureCan();
  const isBranchesFeatureCan = featureCan(Features.Branches);

  return (
    <ARAgingDrawerHeader
      isOpen={isFilterDrawerOpen}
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
              panel={<ARAgingSummaryHeaderGeneral />}
            />
            {isBranchesFeatureCan && (
              <Tab
                id="dimensions"
                title={<T id={'dimensions'} />}
                panel={<ARAgingSummaryHeaderDimensions />}
              />
            )}
          </Tabs>

          <div className="financial-header-drawer__footer">
            <Button className={'mr1'} intent={Intent.PRIMARY} type={'submit'}>
              <T id={'calculate_report'} />
            </Button>
            <Button onClick={handleCancelClick} minimal={true}>
              <T id={'cancel'} />
            </Button>
          </div>
        </Form>
      </ReportFilterForm>
    </ARAgingDrawerHeader>
  );
}

export const ARAgingSummaryHeader = FF.pipe(
  ARAgingSummaryHeaderInner,
  withARAgingSummary(({ ARAgingSummaryFilterDrawer }) => ({
    isFilterDrawerOpen: ARAgingSummaryFilterDrawer,
  })),
  withARAgingSummaryActions,
);

const ARAgingDrawerHeader = styled(FinancialStatementHeader)`
  .${NS}-drawer {
    max-height: 520px;
  }
`;
