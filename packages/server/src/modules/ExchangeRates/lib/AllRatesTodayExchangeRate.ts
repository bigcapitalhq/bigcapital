import Axios from 'axios';
import {
  ALLRATESTODAY_LATEST_URL,
  EchangeRateErrors,
  IExchangeRateService,
} from './types';
import { ServiceError } from '@/modules/Items/ServiceError';

/**
 * European Central Bank reference rates through a Frankfurter-compatible
 * endpoint. Needs no API key; covers the ~30 currencies in the ECB table.
 */
export class AllRatesTodayExchangeRate implements IExchangeRateService {
  private url: string;

  constructor(url?: string) {
    this.url = url || ALLRATESTODAY_LATEST_URL;
  }

  /**
   * Gets the latest exchange rate.
   * @param {string} baseCurrency
   * @param {string} toCurrency
   * @returns {Promise<number>}
   */
  public async latest(
    baseCurrency: string,
    toCurrency: string,
  ): Promise<number> {
    if (baseCurrency === toCurrency) {
      return 1;
    }
    let rate: unknown;

    try {
      const result = await Axios.get(this.url, {
        params: { from: baseCurrency, to: toCurrency },
        timeout: 10000,
      });
      rate = result.data?.rates?.[toCurrency];
    } catch (error) {
      if (error.response?.status === 400 || error.response?.status === 404) {
        throw new ServiceError(
          EchangeRateErrors.EX_RATE_INVALID_BASE_CURRENCY,
          'The given base currency is not in the ECB reference rates.',
        );
      }
      throw new ServiceError(
        EchangeRateErrors.EX_RATE_SERVICE_UNAVAILABLE,
        'The exchange rate service could not be reached.',
      );
    }
    if (typeof rate !== 'number') {
      throw new ServiceError(
        EchangeRateErrors.EX_RATE_SERVICE_NOT_ALLOWED,
        'Getting the exchange rate from the given base currency to the given currency is not allowed.',
      );
    }
    return rate;
  }
}
