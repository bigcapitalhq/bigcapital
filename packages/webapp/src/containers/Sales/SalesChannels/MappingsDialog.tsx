import {
  Callout,
  Checkbox,
  Classes,
  Dialog,
  DialogBody,
  FormGroup,
  HTMLSelect,
  Intent,
  Spinner,
} from '@blueprintjs/core';
import { useState } from 'react';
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
import { ACCOUNT_TYPE } from '@/constants/accountTypes';
import { Features } from '@/constants/features';
import { useAccounts } from '@/hooks/query/accounts';
import { useBranches } from '@/hooks/query/branches';
import { useCustomers } from '@/hooks/query/customers';
import { useTaxRates } from '@/hooks/query/tax-rates';
import { useFeatureCan } from '@/hooks/state/feature';

interface Choice {
  value: number;
  label: string;
}

interface FieldProps {
  name: string;
  label: string;
  options: Choice[];
  selected?: number;
  optional?: boolean;
}

/** Keeps required and intentionally unmapped options distinct. */
function MappingField({
  name,
  label,
  options,
  selected,
  optional,
}: FieldProps) {
  return (
    <FormGroup label={label} labelFor={name}>
      <HTMLSelect
        id={name}
        name={name}
        fill
        required={!optional}
        defaultValue={selected ?? ''}
        options={[
          {
            value: '',
            label: intl.get(
              optional ? 'sales_channels.unmapped' : 'sales_channels.choose',
            ),
          },
          ...options,
        ]}
      />
    </FormGroup>
  );
}

/** Combines saved mappings with identifiers observed in the current register. */
function mappingKeys(channel: SalesChannel) {
  const shopify = channel.provider === 'shopify';
  const gateways = new Map<string, number | undefined>(
    shopify
      ? [['shopify_payments', undefined]]
      : [
          ['woocommerce_payments', undefined],
          ['cod', undefined],
        ],
  );
  const taxes = new Map<string, number | undefined>();
  const taxLabels = new Map<string, string>();
  for (const row of channel.mappings?.gateways ?? []) {
    if (!shopify || gateways.has(row.method))
      gateways.set(row.method, row.clearingAccountId);
  }
  for (const row of channel.mappings?.taxes ?? [])
    taxes.set(row.rateId, row.taxRateId);
  for (const order of channel.records) {
    if (!shopify && order.method && !gateways.has(order.method))
      gateways.set(order.method, undefined);
    for (const [id, label] of Object.entries(order.taxLabels ?? {}))
      taxLabels.set(id, label);
    for (const line of order.lines) {
      if (line.rateId && !taxes.has(line.rateId))
        taxes.set(line.rateId, undefined);
    }
  }
  return { gateways, taxes, taxLabels };
}

/** Maps base-currency contacts, income lines, gateways and observed tax rates. */
export function MappingsDialog({
  channel: current,
  close,
  busy,
  submit,
}: ChannelDialogProps) {
  const [channel] = useState(current);
  const shopify = channel.provider === 'shopify';
  const { featureCan } = useFeatureCan();
  const branchesEnabled = featureCan(Features.Branches);
  const taxesEnabled = featureCan(Features.SalesTax);
  const customers = useCustomers({ page_size: 10000 });
  const accounts = useAccounts();
  const branches = useBranches({}, { enabled: branchesEnabled });
  const rates = useTaxRates({ enabled: taxesEnabled });
  const loading =
    accounts.isLoading ||
    customers.isLoading ||
    branches.isLoading ||
    rates.isLoading;
  const failed =
    accounts.isError ||
    customers.isError ||
    (branchesEnabled && branches.isError) ||
    (taxesEnabled && rates.isError);
  const prior = channel.mappings;
  const { gateways, taxes, taxLabels } = mappingKeys(channel);
  const buyers: Choice[] = [];
  const income: Choice[] = [];
  const banks: Choice[] = [];
  const cash: Choice[] = [];
  const taxOptions: Choice[] = [];
  const branchOptions: Choice[] = [];

  for (const buyer of customers.data?.data ?? []) {
    if (buyer.active && buyer.currencyCode === channel.currency)
      buyers.push({ value: buyer.id, label: buyer.displayName });
  }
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

  /** Submits only user-selected gateway and tax bindings under the reviewed version. */
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const salesAccountId = Number(form.get('salesAccountId'));
    const values: ChannelMappings = {
      version: channel.version,
      customerId: Number(form.get('customerId')),
      ...(branchesEnabled && { branchId: Number(form.get('branchId')) }),
      salesAccountId,
      shippingAccountId: Number(form.get('shippingAccountId')),
      feeAccountId: shopify ? salesAccountId : Number(form.get('feeAccountId')),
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

  /** Offers cash accounts for cash on delivery and bank accounts for every payment method. */
  function gatewayField([method, id]: [string, number | undefined]) {
    return (
      <MappingField
        key={method}
        label={paymentMethodLabel(method)}
        name={'gateway-' + method}
        options={method === 'cod' ? [...cash, ...banks] : banks}
        selected={id}
        optional={!shopify}
      />
    );
  }

  /** Displays an internal rate selector for each observed store tax ID. */
  function taxField([rateId, id]: [string, number | undefined]) {
    return (
      <MappingField
        key={rateId}
        label={
          taxLabels.get(rateId) ??
          intl.get('sales_channels.rate', { id: rateId })
        }
        name={'tax-' + rateId}
        options={taxOptions}
        selected={id}
        optional
      />
    );
  }

  return (
    <Dialog
      isOpen
      title={intl.get('sales_channels.mappings')}
      onClose={close}
      className={styles.wideDialog}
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
                (!banks.length && (shopify || !cash.length))) && (
                <Callout intent={Intent.WARNING}>
                  {intl.get(
                    shopify
                      ? 'sales_channels.shopify.mapping_missing'
                      : 'sales_channels.mapping_missing',
                    {
                      currency: channel.currency,
                    },
                  )}
                </Callout>
              )}
              <div className={styles.fields}>
                <MappingField
                  name="customerId"
                  label={intl.get('sales_channels.customer')}
                  options={buyers}
                  selected={prior?.customerId}
                />
                {branchesEnabled && (
                  <MappingField
                    name="branchId"
                    label={intl.get('sales_channels.branch')}
                    options={branchOptions}
                    selected={prior?.branchId}
                  />
                )}
                <MappingField
                  name="salesAccountId"
                  label={intl.get('sales_channels.product')}
                  options={income}
                  selected={prior?.salesAccountId}
                />
                <MappingField
                  name="shippingAccountId"
                  label={intl.get('sales_channels.shipping')}
                  options={income}
                  selected={prior?.shippingAccountId}
                />
                {!shopify && (
                  <MappingField
                    name="feeAccountId"
                    label={intl.get('sales_channels.fee')}
                    options={income}
                    selected={prior?.feeAccountId}
                  />
                )}
              </div>
              <h4>{intl.get('sales_channels.clearing')}</h4>
              <p className={Classes.TEXT_MUTED}>
                {intl.get(
                  shopify
                    ? 'sales_channels.shopify.clearing_hint'
                    : 'sales_channels.clearing_hint',
                )}
              </p>
              <div className={styles.fields}>
                {Array.from(gateways, gatewayField)}
              </div>
              {taxes.size > 0 && (
                <>
                  <h4>
                    {intl.get(
                      shopify
                        ? 'sales_channels.shopify.tax_rates'
                        : 'sales_channels.tax_rates',
                    )}
                  </h4>
                  {taxesEnabled ? (
                    <div className={styles.fields}>
                      {Array.from(taxes, taxField)}
                    </div>
                  ) : (
                    <p>{intl.get('sales_channels.tax_disabled')}</p>
                  )}
                </>
              )}
              <Checkbox
                required
                name="nonInventory"
                defaultChecked={prior?.confirmNonInventory}
                label={intl.get('sales_channels.non_stock')}
              />
            </>
          )}
        </DialogBody>
        <ChannelFooter
          busy={busy}
          close={close}
          label={intl.get('save')}
          disabled={loading || failed}
        />
      </form>
    </Dialog>
  );
}
