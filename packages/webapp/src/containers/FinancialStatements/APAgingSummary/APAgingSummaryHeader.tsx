import { Tabs, Tab, Button, Intent } from '@blueprintjs/core';
import { Form } from 'formik';
import * as FF from 'fp-ts/function';
import styled from 'styled-components';
import { ReportFilterForm } from '../ReportFilterForm';
import { APAgingSummaryHeaderDimensions } from './APAgingSummaryHeaderDimensions';
import { APAgingSummaryHeaderGeneral } from './APAgingSummaryHeaderGeneral';
import {
  getAPAgingSummaryQuerySchema,
  getDefaultAPAgingSummaryQuery,
} from './common';
import { withAPAgingSummary } from './withAPAgingSummary';
import {
  withAPAgingSummaryActions,
  WithAPAgingSummaryActionsProps,
} from './withAPAgingSummaryActions';
import type { FormikHelpers } from 'formik';
import { FormattedMessage as T } from '@/components';
import { Features } from '@/constants';
import { NS } from '@/constants/classes';
import { FinancialStatementHeader } from '@/containers/FinancialStatements/FinancialStatementHeader';
import { useFeatureCan } from '@/hooks/state';
import { transformToForm } from '@/utils';

type APAgingSummaryFormValues = ReturnType<
  typeof getDefaultAPAgingSummaryQuery
>;

interface APAgingSummaryHeaderOwnProps {
  pageFilter: APAgingSummaryFormValues;
  onSubmitFilter: (values: APAgingSummaryFormValues) => void;
}

type APAgingSummaryHeaderProps = APAgingSummaryHeaderOwnProps & {
  isFilterDrawerOpen: boolean;
} & Pick<WithAPAgingSummaryActionsProps, 'toggleAPAgingSummaryFilterDrawer'>;

function APAgingSummaryHeaderInner({
  pageFilter,
  onSubmitFilter,
  toggleAPAgingSummaryFilterDrawer: toggleFilterDrawerDisplay,
  isFilterDrawerOpen,
}: APAgingSummaryHeaderProps) {
  const validationSchema = getAPAgingSummaryQuerySchema();
  const defaultValues = getDefaultAPAgingSummaryQuery();
  const initialValues = transformToForm(
    { ...defaultValues, ...pageFilter },
    defaultValues,
  ) as APAgingSummaryFormValues;

  const handleSubmit = (
    values: APAgingSummaryFormValues,
    { setSubmitting }: FormikHelpers<APAgingSummaryFormValues>,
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
    <APAgingDrawerHeader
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
              id={'general'}
              title={<T id={'general'} />}
              panel={<APAgingSummaryHeaderGeneral />}
            />
            {isBranchesFeatureCan && (
              <Tab
                id="dimensions"
                title={<T id={'dimensions'} />}
                panel={<APAgingSummaryHeaderDimensions />}
              />
            )}
          </Tabs>
          <div className={'financial-header-drawer__footer'}>
            <Button className={'mr1'} intent={Intent.PRIMARY} type={'submit'}>
              <T id={'calculate_report'} />
            </Button>
            <Button onClick={handleCancelClick} minimal={true}>
              <T id={'cancel'} />
            </Button>
          </div>
        </Form>
      </ReportFilterForm>
    </APAgingDrawerHeader>
  );
}

export const APAgingSummaryHeader = FF.pipe(
  APAgingSummaryHeaderInner,
  withAPAgingSummary(({ APAgingSummaryFilterDrawer }) => ({
    isFilterDrawerOpen: APAgingSummaryFilterDrawer,
  })),
  withAPAgingSummaryActions,
);

const APAgingDrawerHeader = styled(FinancialStatementHeader)`
  .${NS}-drawer {
    max-height: 520px;
  }
`;
