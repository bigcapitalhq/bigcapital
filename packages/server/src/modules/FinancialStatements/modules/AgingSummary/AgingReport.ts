import * as moment from 'moment';
import { IAgingPeriod } from './AgingSummary.types';
import { FinancialSheet } from '../../common/FinancialSheet';

export class AgingReport extends FinancialSheet {
  /**
   * Retrieve the aging periods range. Both ends of each period are inclusive,
   * and the first period starts on the first overdue day.
   * @param {string} asDay
   * @param {number} agingDaysBefore
   * @param {number} agingPeriodsFreq
   */
  public agingRangePeriods(
    asDay: Date | string,
    agingDaysBefore: number,
    agingPeriodsFreq: number,
  ): IAgingPeriod[] {
    const agingPeriods: IAgingPeriod[] = [];
    const startingAging = moment(asDay).startOf('day');

    let beforeDays = 1;
    let toDays = 0;

    for (let period = 1; period <= agingPeriodsFreq; period++) {
      const currentAging = startingAging.clone().subtract(1, 'day');
      startingAging.subtract(agingDaysBefore, 'days').endOf('day');
      toDays += agingDaysBefore;

      agingPeriods.push({
        fromPeriod: moment(currentAging).format('YYYY-MM-DD'),
        toPeriod: moment(startingAging).format('YYYY-MM-DD'),
        beforeDays,
        toDays: toDays,
        ...(period === agingPeriodsFreq
          ? {
              toPeriod: null,
              toDays: null,
            }
          : {}),
      });
      beforeDays += agingDaysBefore;
    }
    return agingPeriods;
  }
}
