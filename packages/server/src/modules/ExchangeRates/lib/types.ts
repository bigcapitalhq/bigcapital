export interface IExchangeRateService {
  latest(baseCurrency: string, toCurrency: string): Promise<number>;
}

export enum ExchangeRateServiceType {
  OpenExchangeRate = 'OpenExchangeRate',
  AllRatesToday = 'AllRatesToday',
}

/**
 * Maps the `EXCHANGE_RATE_SERVICE` env value to a service type.
 * Unknown or empty values keep Open Exchange Rates.
 */
export const getExchangeRateServiceType = (
  value?: string,
): ExchangeRateServiceType => {
  switch ((value || '').trim().toLowerCase()) {
    case 'allratestoday':
      return ExchangeRateServiceType.AllRatesToday;
    default:
      return ExchangeRateServiceType.OpenExchangeRate;
  }
};

export enum EchangeRateErrors {
  EX_RATE_SERVICE_NOT_ALLOWED = 'EX_RATE_SERVICE_NOT_ALLOWED',
  EX_RATE_LIMIT_EXCEEDED = 'EX_RATE_LIMIT_EXCEEDED',
  EX_RATE_SERVICE_API_KEY_REQUIRED = 'EX_RATE_SERVICE_API_KEY_REQUIRED',
  EX_RATE_INVALID_BASE_CURRENCY = 'EX_RATE_INVALID_BASE_CURRENCY',
  EX_RATE_SERVICE_UNAVAILABLE = 'EX_RATE_SERVICE_UNAVAILABLE',
}

export const OPEN_EXCHANGE_RATE_LATEST_URL =
  'https://openexchangerates.org/api/latest.json';

export const ALLRATESTODAY_LATEST_URL =
  'https://allratestoday.com/api/compat/frankfurter/latest';
