import {
  Callout,
  Checkbox,
  Classes,
  Dialog,
  DialogBody,
  FormGroup,
  Intent,
  MenuItem,
  Spinner,
} from '@blueprintjs/core';
import { Select } from '@blueprintjs/select';
import { useId, useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import { ChannelFooter } from './ConnectionDialogs';
import { paymentMethodLabel } from './paymentMethods';
import styles from './SalesChannels.module.scss';
import type { ChannelDialogProps } from './SalesChannelsPage';
import type {
  ChannelMappings,
  SalesChannel,
} from '@/hooks/query/sales-channels/queries';
import type { FormEvent } from 'react';
import { FieldRequiredHint, SelectButton } from '@/components';
import { ACCOUNT_TYPE } from '@/constants/accountTypes';
import { Features } from '@/constants/features';
import { useAccounts } from '@/hooks/query/accounts';
import { useBranches } from '@/hooks/query/branches';
import { useCustomers } from '@/hooks/query/customers';
import { useChannelMappingOptions } from '@/hooks/query/sales-channels/queries';
import { useTaxRates } from '@/hooks/query/tax-rates';
import { useFeatureCan } from '@/hooks/state/feature';

interface Choice {
  value: number | null;
  label: string;
}

interface FieldProps {
  name: string;
  label: string;
  options: Choice[];
  selected?: Choice;
  onChange: (name: string, value: Choice['value']) => void;
  optional?: boolean;
}

/**
 * Searches the full display label, including any account code or tax percentage.
 */
function matchesChoice(query: string, choice: Choice) {
  return choice.label.toLowerCase().includes(query.trim().toLowerCase());
}

/**
 * Keeps required and intentionally unmapped options distinct.
 */
function MappingField({
  name,
  label,
  options,
  selected,
  onChange,
  optional,
}: FieldProps) {
  const id = useId();
  const unmapped = { value: null, label: intl.get('sales_channels.unmapped') };
  const current = selected ?? (optional ? unmapped : undefined);

  /**
   * Submits the chosen ID or explicitly clears an optional mapping.
   */
  function select(choice: Choice) {
    onChange(name, choice.value);
  }

  return (
    <FormGroup
      label={label}
      labelFor={id}
      labelInfo={!optional && <FieldRequiredHint />}
    >
      <input type="hidden" name={name} value={selected?.value ?? ''} />
      <Select
        fill
        items={optional ? [unmapped, ...options] : options}
        itemsEqual="value"
        itemPredicate={matchesChoice}
        onItemSelect={select}
        resetOnClose
        placeholder={intl.get('search')}
        inputProps={{ 'aria-label': label }}
        menuProps={{ 'aria-label': label }}
        noResults={<MenuItem disabled text={intl.get('no_results')} />}
        popoverProps={{
          minimal: true,
          matchTargetWidth: true,
          captureDismiss: true,
        }}
        itemRenderer={
          /**
           * Keep the saved choice marked while navigating search results.
           */
          (choice, { handleClick, handleFocus, id, modifiers, ref }) => (
            <MenuItem
              key={choice.value ?? 'unmapped'}
              id={id}
              ref={ref}
              roleStructure="listoption"
              active={modifiers.active}
              selected={choice.value === current?.value}
              text={choice.label}
              onClick={handleClick}
              onFocus={handleFocus}
            />
          )
        }
      >
        <SelectButton
          id={id}
          type="button"
          aria-label={label}
          aria-describedby={id + '-value'}
          fill
          size="large"
          alignText="start"
          ellipsizeText
          className={selected ? 'is-selected' : undefined}
          text={
            <span id={id + '-value'}>
              {current?.label ?? intl.get('sales_channels.choose')}
            </span>
          }
        />
      </Select>
    </FormGroup>
  );
}

/**
 * Combines saved mappings with identifiers observed in the current register.
 */
function mappingKeys(
  channel: SalesChannel,
  options: ReturnType<typeof useChannelMappingOptions>['data'],
) {
  const gateways = new Map<string, number | undefined>([
    ['woocommerce_payments', undefined],
    ['cod', undefined],
  ]);
  const taxes = new Map<string, number | undefined>();
  for (const row of channel.mappings?.gateways ?? [])
    gateways.set(row.method, row.clearingAccountId);
  for (const row of channel.mappings?.taxes ?? [])
    taxes.set(row.rateId, row.taxRateId);
  for (const method of options?.methods ?? [])
    if (!gateways.has(method)) gateways.set(method, undefined);
  for (const rateId of options?.rateIds ?? [])
    if (!taxes.has(rateId)) taxes.set(rateId, undefined);
  return { gateways, taxes };
}

/**
 * Maps base-currency contacts, income lines, gateways and observed tax rates.
 */
export function MappingsDialog({
  channel: current,
  close,
  busy,
  submit,
}: ChannelDialogProps) {
  const [channel] = useState(current);
  const [edits, setEdits] = useState<Record<string, Choice['value']>>({});
  const { featureCan } = useFeatureCan();
  const branchesEnabled = featureCan(Features.Branches);
  const taxesEnabled = featureCan(Features.SalesTax);
  const customers = useCustomers({ page_size: 10000 });
  const accounts = useAccounts();
  const branches = useBranches({}, { enabled: branchesEnabled });
  const rates = useTaxRates({ enabled: taxesEnabled });
  const options = useChannelMappingOptions(channel.id);
  const loading =
    options.isLoading ||
    accounts.isLoading ||
    customers.isLoading ||
    branches.isLoading ||
    rates.isLoading;
  const failed =
    options.isError ||
    accounts.isError ||
    customers.isError ||
    (branchesEnabled && branches.isError) ||
    (taxesEnabled && rates.isError);
  const prior = channel.mappings;
  const { gateways, taxes } = useMemo(
    /**
     * Read the payment methods and tax IDs once for the reviewed orders.
     */
    () => mappingKeys(channel, options.data),
    [channel, options.data],
  );
  const buyers = useMemo(
    /**
     * Keep the customer list stable when editing other mappings.
     */
    () => {
      const options: Choice[] = [];
      for (const buyer of customers.data?.data ?? []) {
        if (buyer.active && buyer.currencyCode === channel.currency)
          options.push({ value: buyer.id, label: buyer.displayName });
      }
      return options;
    },
    [customers.data, channel.currency],
  );
  const income: Choice[] = [];
  const banks: Choice[] = [];
  const cash: Choice[] = [];
  const taxOptions: Choice[] = [];
  const branchOptions: Choice[] = [];

  for (const account of accounts.data ?? []) {
    if (!account.active || account.currencyCode !== channel.currency) continue;
    const choice = {
      value: account.id,
      label: [account.code, account.name].filter(Boolean).join(' · '),
    };
    if (account.accountType === ACCOUNT_TYPE.BANK) banks.push(choice);
    if (account.accountType === ACCOUNT_TYPE.CASH) cash.push(choice);
    if (
      account.accountType === ACCOUNT_TYPE.INCOME ||
      account.accountType === ACCOUNT_TYPE.OTHER_INCOME
    )
      income.push(choice);
  }
  for (const rate of rates.data ?? []) {
    if (rate.active && !rate.isCompound)
      taxOptions.push({
        value: rate.id,
        label: rate.nameFormatted || rate.name + ' · ' + rate.rate + '%',
      });
  }
  for (const branch of branches.data ?? [])
    branchOptions.push({ value: branch.id, label: branch.name });

  /**
   * Keeps an explicit choice to leave a mapping for review separate from an untouched field.
   */
  function changeMapping(name: string, value: Choice['value']) {
    setEdits({ ...edits, [name]: value });
  }

  /**
   * Resolves both saved and edited IDs against the currently eligible choices.
   */
  function bind(name: string, options: Choice[], saved?: number) {
    const value = edits[name] === undefined ? saved : edits[name];
    const selected = options.find(
      /**
       * Ignore mappings whose account or contact is no longer available.
       */
      (choice) => choice.value === value,
    );
    return { name, options, selected, onChange: changeMapping };
  }

  const customer = bind('customerId', buyers, prior?.customerId);
  const branch = bind('branchId', branchOptions, prior?.branchId);
  const sales = bind('salesAccountId', income, prior?.salesAccountId);
  const shipping = bind('shippingAccountId', income, prior?.shippingAccountId);
  const fee = bind('feeAccountId', income, prior?.feeAccountId);
  const incomplete =
    loading ||
    failed ||
    !customer.selected ||
    (branchesEnabled && !branch.selected) ||
    !sales.selected ||
    !shipping.selected ||
    !fee.selected;

  /**
   * Submits only user-selected gateway and tax bindings under the reviewed version.
   */
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (incomplete) return;
    const form = new FormData(event.currentTarget);
    const values: ChannelMappings = {
      version: channel.version,
      customerId: Number(form.get('customerId')),
      ...(branchesEnabled && { branchId: Number(form.get('branchId')) }),
      salesAccountId: Number(form.get('salesAccountId')),
      shippingAccountId: Number(form.get('shippingAccountId')),
      feeAccountId: Number(form.get('feeAccountId')),
      gateways: [],
      taxes: [],
      confirmNonInventory: form.has('nonInventory'),
    };
    for (const method of gateways.keys()) {
      const clearingAccountId = Number(form.get('gateway-' + method));
      if (clearingAccountId)
        values.gateways.push({ method, clearingAccountId });
    }
    if (taxesEnabled) {
      for (const rateId of taxes.keys()) {
        const taxRateId = Number(form.get('tax-' + rateId));
        if (taxRateId) values.taxes.push({ rateId, taxRateId });
      }
    }
    submit({ type: 'mappings', values });
  }

  /**
   * Offers cash accounts for cash on delivery and bank accounts for every payment method.
   */
  function gatewayField([method, id]: [string, number | undefined]) {
    return (
      <MappingField
        key={method}
        label={paymentMethodLabel(method)}
        {...bind(
          'gateway-' + method,
          method === 'cod' ? [...cash, ...banks] : banks,
          id,
        )}
        optional
      />
    );
  }

  /**
   * Displays an internal rate selector for each observed store tax ID.
   */
  function taxField([rateId, id]: [string, number | undefined]) {
    return (
      <MappingField
        key={rateId}
        label={intl.get('sales_channels.rate', { id: rateId })}
        {...bind('tax-' + rateId, taxOptions, id)}
        optional
      />
    );
  }

  return (
    <Dialog
      isOpen
      title={intl.get('sales_channels.mappings')}
      onClose={close}
      className={styles.dialog}
    >
      <form onSubmit={save}>
        <DialogBody>
          {loading ? (
            <Spinner size={24} />
          ) : failed ? (
            <Callout intent={Intent.DANGER}>
              {intl.get('sales_channels.mapping_error')}
            </Callout>
          ) : (
            <>
              <p>
                {intl.get('sales_channels.mapping_intro', {
                  currency: channel.currency,
                })}
              </p>
              {(!buyers.length ||
                !income.length ||
                (!banks.length && !cash.length)) && (
                <Callout intent={Intent.WARNING}>
                  {intl.get('sales_channels.mapping_missing', {
                    currency: channel.currency,
                  })}
                </Callout>
              )}
              <div className={styles.fields}>
                <MappingField
                  label={intl.get('sales_channels.customer')}
                  {...customer}
                />
                {branchesEnabled && (
                  <MappingField
                    label={intl.get('sales_channels.branch')}
                    {...branch}
                  />
                )}
                <MappingField
                  label={intl.get('sales_channels.product')}
                  {...sales}
                />
                <MappingField
                  label={intl.get('sales_channels.shipping')}
                  {...shipping}
                />
                <MappingField label={intl.get('sales_channels.fee')} {...fee} />
              </div>
              <h4>{intl.get('sales_channels.clearing')}</h4>
              <p className={Classes.TEXT_MUTED}>
                {intl.get('sales_channels.clearing_hint')}
              </p>
              <div className={styles.fields}>
                {Array.from(gateways, gatewayField)}
              </div>
              {taxes.size > 0 && (
                <>
                  <h4>{intl.get('sales_channels.tax_rates')}</h4>
                  {taxesEnabled ? (
                    <div className={styles.fields}>
                      {Array.from(taxes, taxField)}
                    </div>
                  ) : (
                    <p>{intl.get('sales_channels.tax_disabled')}</p>
                  )}
                </>
              )}
              {channel.productTrackingEnabled ? (
                <p>{intl.get('sales_channels.tracked_stock')}</p>
              ) : (
                <Checkbox
                  required
                  size="large"
                  name="nonInventory"
                  defaultChecked={prior?.confirmNonInventory}
                  label={intl.get('sales_channels.non_stock')}
                />
              )}
            </>
          )}
        </DialogBody>
        <ChannelFooter
          busy={busy}
          close={close}
          label={intl.get('save')}
          disabled={incomplete}
        />
      </form>
    </Dialog>
  );
}
