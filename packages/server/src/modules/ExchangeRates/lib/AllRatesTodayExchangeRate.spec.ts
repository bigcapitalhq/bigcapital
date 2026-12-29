import Axios from 'axios';
import { AllRatesTodayExchangeRate } from './AllRatesTodayExchangeRate';
import {
  ALLRATESTODAY_LATEST_URL,
  EchangeRateErrors,
  ExchangeRateServiceType,
  getExchangeRateServiceType,
} from './types';

jest.mock('axios');

const mockedGet = Axios.get as jest.Mock;

describe('AllRatesTodayExchangeRate', () => {
  beforeEach(() => {
    mockedGet.mockReset();
  });

  it('returns the rate for the requested currency', async () => {
    mockedGet.mockResolvedValue({
      data: {
        amount: 1,
        base: 'USD',
        date: '2026-12-11',
        rates: { EUR: 0.92 },
      },
    });
    const service = new AllRatesTodayExchangeRate();

    await expect(service.latest('USD', 'EUR')).resolves.toBe(0.92);
    expect(mockedGet).toHaveBeenCalledWith(ALLRATESTODAY_LATEST_URL, {
      params: { from: 'USD', to: 'EUR' },
      timeout: 10000,
    });
  });

  it('returns 1 for the same currency without a request', async () => {
    const service = new AllRatesTodayExchangeRate();

    await expect(service.latest('EUR', 'EUR')).resolves.toBe(1);
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it('throws when the target currency is not quoted', async () => {
    mockedGet.mockResolvedValue({
      data: { amount: 1, base: 'USD', date: '2026-12-11', rates: {} },
    });
    const service = new AllRatesTodayExchangeRate();

    await expect(service.latest('USD', 'NGN')).rejects.toMatchObject({
      errorType: EchangeRateErrors.EX_RATE_SERVICE_NOT_ALLOWED,
    });
  });

  it('throws an invalid base currency error on HTTP 400', async () => {
    mockedGet.mockRejectedValue({ response: { status: 400 } });
    const service = new AllRatesTodayExchangeRate();

    await expect(service.latest('NGN', 'USD')).rejects.toMatchObject({
      errorType: EchangeRateErrors.EX_RATE_INVALID_BASE_CURRENCY,
    });
  });

  it('throws a service unavailable error on network failure', async () => {
    mockedGet.mockRejectedValue(new Error('timeout'));
    const service = new AllRatesTodayExchangeRate();

    await expect(service.latest('USD', 'EUR')).rejects.toMatchObject({
      errorType: EchangeRateErrors.EX_RATE_SERVICE_UNAVAILABLE,
    });
  });
});

describe('getExchangeRateServiceType', () => {
  it('keeps Open Exchange Rates by default', () => {
    expect(getExchangeRateServiceType(undefined)).toBe(
      ExchangeRateServiceType.OpenExchangeRate,
    );
    expect(getExchangeRateServiceType('open-exchange-rate')).toBe(
      ExchangeRateServiceType.OpenExchangeRate,
    );
  });

  it('selects AllRatesToday when configured', () => {
    expect(getExchangeRateServiceType('allratestoday')).toBe(
      ExchangeRateServiceType.AllRatesToday,
    );
  });
});
