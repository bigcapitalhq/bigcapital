import { Classes, H4, H5, HTMLTable, Tag } from '@blueprintjs/core';
import { snakeCase } from 'lodash';
import intl from 'react-intl-universal';
import {
  categoryAccounts,
  compareBankRow,
  formatBankAmount,
  t,
  type previewBankUpdate,
} from './bankUpdate';
import styles from './BankUpdateSummary.module.scss';
import type {
  AccountsList,
  BankUpdateReviewDto,
  BankUpdateRowDto,
} from '@bigcapital/sdk-ts';
import type { ReactNode } from 'react';
import { DetailItem, DetailsMenu } from '@/components';
import { getAddMoneyInOptions, getAddMoneyOutOptions } from '@/constants';
import { formatReconciliationDate as displayDate } from '@/containers/CashFlow/AccountTransactions/Reconciliation/utils';

type Preview = ReturnType<typeof previewBankUpdate>;
type RowComparison = ReturnType<typeof compareBankRow>;

// Replace Blueprint's inset footer divider with two 1px lines separated by 2px.
const differenceBorder = {
  borderTop: '1px solid var(--color-gray2)',
  boxShadow:
    'inset 0 2px var(--color-card-background), inset 0 3px var(--color-gray2)',
};

/** Show a signed amount with its currency code and full bank precision. */
function BankAmount({
  amount,
  currencyCode,
}: Pick<BankUpdateRowDto, 'amount' | 'currencyCode'>) {
  return <bdi dir="ltr">{formatBankAmount(amount, currencyCode)}</bdi>;
}

/** Color the signed change independently of the bank's original withdrawal or deposit. */
function BankDifference({
  amount,
  formatted,
}: NonNullable<RowComparison['difference']>) {
  const className =
    amount < 0 ? styles.negative : amount > 0 ? styles.positive : undefined;
  return (
    <bdi dir="ltr" className={className}>
      {formatted}
    </bdi>
  );
}

/** Keep the original value, bank value and signed difference together. */
function Comparison({
  original,
  latest,
  difference,
  grouped = false,
}: {
  original: ReactNode;
  latest: ReactNode;
  difference: Preview['difference'];
  grouped?: boolean;
}) {
  return (
    <HTMLTable className={styles.comparisonTable}>
      <thead>
        <tr>
          <th scope="col">{t(grouped ? 'original_total' : 'recorded')}</th>
          <th scope="col">{t(grouped ? 'new_total' : 'latest')}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>{original}</td>
          <td>{latest}</td>
        </tr>
      </tbody>
      {difference && (
        <tfoot>
          <tr>
            <th scope="row" style={differenceBorder}>
              {intl.get('banking.reconciliation.difference')}
            </th>
            <td style={differenceBorder}>
              <BankDifference {...difference} />
            </td>
          </tr>
        </tfoot>
      )}
    </HTMLTable>
  );
}

/** Give date-only corrections the same prominence as amount changes. */
function BankValues({
  row,
  comparison: { dateChanged, dateOnly, difference },
}: {
  row: BankUpdateRowDto;
  comparison: RowComparison;
}) {
  const bank = row.update;
  if (!bank) return null;

  /** Display the calendar date under the amount only when both changed. */
  function value(
    item: Pick<BankUpdateRowDto, 'date' | 'currencyCode' | 'amount'>,
  ) {
    if (dateOnly) return displayDate(item.date);
    return (
      <>
        <BankAmount {...item} />
        {dateChanged && <div>{displayDate(item.date)}</div>}
      </>
    );
  }

  return (
    <Comparison
      original={value(row)}
      latest={bank.removed ? t('removed') : value(bank)}
      difference={difference}
    />
  );
}

/** Compare the full group and explicitly distinguish kept rows from proposed changes. */
function GroupValues({ rows }: { rows: BankUpdateRowDto[] }) {
  return (
    <HTMLTable className={styles.comparisonTable}>
      <thead>
        <tr>
          <th scope="col">{t('recorded')}</th>
          <th scope="col">{t('latest')}</th>
        </tr>
      </thead>
      {rows.map(
        /** Keep each original and reported date with its own source. */
        (row) => {
          const latest = row.update ?? row;
          const { difference } = compareBankRow(row);
          return (
            <tbody key={row.id}>
              <tr>
                <th colSpan={2} scope="rowgroup">
                  <bdi>{row.description || displayDate(row.date)}</bdi>{' '}
                  {row.update && (
                    <Tag minimal>
                      {t(row.update.resolved ? 'kept' : 'badge')}
                    </Tag>
                  )}
                </th>
              </tr>
              <tr>
                <td>
                  <BankAmount {...row} />
                  <div>{displayDate(row.date)}</div>
                </td>
                <td>
                  {row.update?.removed ? (
                    t('removed')
                  ) : (
                    <>
                      <BankAmount {...latest} />
                      <div>{displayDate(latest.date)}</div>
                    </>
                  )}
                  {difference && (
                    <div>
                      {intl.get('banking.reconciliation.difference')}{' '}
                      <BankDifference {...difference} />
                    </div>
                  )}
                </td>
              </tr>
            </tbody>
          );
        },
      )}
    </HTMLTable>
  );
}

/** Explain the sync event without assuming the bank supplied a reason. */
function bankUpdateExplanation(
  rows: BankUpdateRowDto[],
  comparison: RowComparison,
) {
  if (rows.length > 1) return t('why_group');
  if (rows[0].update?.removed) return t('why_removed');
  if (comparison.dateOnly) return t('why_date');
  if (comparison.dateChanged || !comparison.difference) return t('why_details');

  // Withdrawals are signed, so a lower value means a larger charge.
  // The direction of the change doesn't tell us why the bank revised it.
  return t('why_amount');
}

/** Identify the source before showing either a single correction or the grouped posting. */
export function BankUpdateSummary({
  data,
  preview,
  editing,
}: {
  data: BankUpdateReviewDto;
  preview: Preview;
  editing: boolean;
}) {
  const { rows, posting } = data;
  const [row] = rows;
  const grouped = rows.length > 1;
  const direction = intl.get(
    row.amount < 0 ? 'banking.label.withdrawal' : 'banking.label.deposit',
  );
  const title = grouped
    ? t('group_title', { count: rows.length })
    : row.description || posting.description || direction;
  const comparison = compareBankRow(row);
  const { dateChanged, dateOnly } = comparison;
  const showDirection = !grouped && title !== direction;

  return (
    <>
      <section>
        <H4
          dir="auto"
          className={grouped ? undefined : styles.transactionTitle}
        >
          {title}
        </H4>
        <span className={Classes.TEXT_MUTED}>
          {showDirection && direction}
          {showDirection && (!dateChanged || dateOnly) && ' · '}
          {grouped || !dateChanged
            ? displayDate(grouped ? posting.date : row.date)
            : dateOnly && <BankAmount {...row} />}
        </span>{' '}
        {!grouped && row.update?.resolved && <Tag minimal>{t('kept')}</Tag>}
      </section>
      {!grouped && <BankValues row={row} comparison={comparison} />}
      {grouped && preview.versions.length > 0 && (
        <Comparison
          grouped
          original={<bdi dir="ltr">{preview.original}</bdi>}
          latest={<bdi>{preview.proposed}</bdi>}
          difference={preview.difference}
        />
      )}
      {grouped && !editing && <GroupValues rows={rows} />}
      {!editing && (
        <section>
          <H5>{t('why_title')}</H5>
          <span className={Classes.TEXT_MUTED}>
            {bankUpdateExplanation(rows, comparison)}
          </span>
        </section>
      )}
    </>
  );
}

/** Show the existing posting's accounts and the user's memo without changing them. */
export function BankUpdateDetails({
  data,
  accounts,
}: {
  data: BankUpdateReviewDto;
  accounts?: AccountsList;
}) {
  const { posting, rows, accountId } = data;
  const categoryType = snakeCase(posting.transactionType);
  const category = [...getAddMoneyInOptions(), ...getAddMoneyOutOptions()].find(
    /** Resolve the stored category with the same labels used by the form. */
    (option) => option.value === categoryType,
  );
  const bank = accounts?.find(
    /** Identify the bank side of the journal. */
    (account) => account.id === accountId,
  );
  const offset = accounts?.find(
    /** Identify the account selected on categorization. */
    (account) => account.id === posting.creditAccountId,
  );
  const fields = [
    [intl.get('transaction_number'), posting.transactionNumber],
    [intl.get('banking.reconciliation.bank_account'), bank?.name],
    [intl.get('category'), category?.name],
    [
      intl.get(categoryAccounts[categoryType]?.label ?? 'account'),
      offset?.name,
    ],
    [
      intl.get('transaction_date'),
      rows.length === 1 &&
        posting.date.slice(0, 10) !== rows[0].date &&
        displayDate(posting.date),
    ],
    [intl.get('reference_no'), posting.referenceNo],
    [intl.get('description'), posting.description],
  ];

  return (
    <section>
      <H5>{t('details')}</H5>
      <DetailsMenu direction="horizantal" minLabelSize="40%">
        {fields.map(
          /** Omit optional details that were never entered. */
          ([label, value]) =>
            value && (
              <DetailItem
                key={String(label)}
                label={<span className={Classes.TEXT_MUTED}>{label}</span>}
                multiline
              >
                <bdi>{value}</bdi>
              </DetailItem>
            ),
        )}
      </DetailsMenu>
    </section>
  );
}
