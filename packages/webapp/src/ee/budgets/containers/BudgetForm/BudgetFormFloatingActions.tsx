import {
  Button,
  ButtonGroup,
  Intent,
  Menu,
  MenuItem,
  Popover,
  PopoverInteractionKind,
  Position,
} from '@blueprintjs/core';
import { CaretUpIcon } from '@blueprintjs/icons/next';
import classNames from 'classnames';
import { useFormikContext } from 'formik';
import React from 'react';
import { useHistory } from 'react-router-dom';
import styles from './BudgetForm.module.scss';
import { useBudgetFormContext } from './BudgetFormProvider';
import { BudgetPrefillPopover } from './BudgetPrefillPopover';
import type { BudgetFormValues, BudgetPeriod } from './types';
import type { BudgetAccount } from '@bigcapital/sdk-ts';
import { Can, FormattedMessage as T, Group } from '@/components';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import { CLASSES } from '@/constants/classes';

interface BudgetFormFloatingActionsProps {
  periods: BudgetPeriod[];
  visibleAccounts: BudgetAccount[];
}

/**
 * Budget form floating actions.
 */
export function BudgetFormFloatingActions({
  periods,
  visibleAccounts,
}: BudgetFormFloatingActionsProps) {
  const history = useHistory();
  const { isSubmitting, submitForm, resetForm } =
    useFormikContext<BudgetFormValues>();
  const { isNewMode, setSubmitPayload } = useBudgetFormContext();

  // Handle the save button click.
  const handleSubmitClick = () => {
    setSubmitPayload({ redirect: true });
  };

  // Handle the save and new button click.
  const handleSubmitAndNewClick = () => {
    setSubmitPayload({ redirect: false });
    submitForm();
  };

  // Handle the reset button click.
  const handleResetClick = () => {
    resetForm();
  };

  // Handle the cancel button click.
  const handleCancelClick = () => {
    history.goBack();
  };

  return (
    <Group
      className={classNames(CLASSES.PAGE_FORM_FLOATING_ACTIONS, styles.footer)}
      position={'apart'}
      spacing={10}
    >
      <Group spacing={10}>
        <ButtonGroup>
          <Button
            disabled={isSubmitting}
            loading={isSubmitting}
            intent={Intent.PRIMARY}
            type={'submit'}
            onClick={handleSubmitClick}
            text={isNewMode ? <T id={'save'} /> : <T id={'edit'} />}
            style={{ minWidth: '90px' }}
          />
          <Popover
            content={
              <Menu>
                <MenuItem
                  text={<T id={'save_and_new'} />}
                  onClick={handleSubmitAndNewClick}
                />
              </Menu>
            }
            interactionKind={PopoverInteractionKind.CLICK}
            position={Position.BOTTOM_LEFT}
            minimal={true}
          >
            <Button
              disabled={isSubmitting}
              intent={Intent.PRIMARY}
              rightIcon={<CaretUpIcon size={20} />}
            />
          </Popover>
        </ButtonGroup>

        <Button
          disabled={isSubmitting}
          onClick={handleResetClick}
          text={<T id={isNewMode ? 'clear' : 'reset'} />}
        />

        <Button
          disabled={isSubmitting}
          onClick={handleCancelClick}
          text={<T id={'cancel'} />}
        />
      </Group>
      <Can I={ReportsAction.READ_BUDGET_VS_ACTUAL} a={AbilitySubject.Report}>
        <BudgetPrefillPopover
          periods={periods}
          visibleAccounts={visibleAccounts}
        />
      </Can>
    </Group>
  );
}
