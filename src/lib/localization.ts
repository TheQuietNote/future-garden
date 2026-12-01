export type LaunchCountryCode = 'NG' | 'GH' | 'KE' | 'RW';
export type LaunchCurrencyCode = 'NGN' | 'GHS' | 'KES' | 'RWF';

export interface LaunchMarket {
  countryCode: LaunchCountryCode;
  countryName: string;
  currency: LaunchCurrencyCode;
  currencySymbol: string;
  currencyName: string;
  regionHint: string;
}

export const LAUNCH_MARKETS: readonly LaunchMarket[] = [
  {
    countryCode: 'NG',
    countryName: 'Nigeria',
    currency: 'NGN',
    currencySymbol: '₦',
    currencyName: 'Nigerian Naira',
    regionHint: 'West Africa',
  },
  {
    countryCode: 'GH',
    countryName: 'Ghana',
    currency: 'GHS',
    currencySymbol: 'GH₵',
    currencyName: 'Ghanaian Cedi',
    regionHint: 'West Africa',
  },
  {
    countryCode: 'KE',
    countryName: 'Kenya',
    currency: 'KES',
    currencySymbol: 'KSh',
    currencyName: 'Kenyan Shilling',
    regionHint: 'East Africa',
  },
  {
    countryCode: 'RW',
    countryName: 'Rwanda',
    currency: 'RWF',
    currencySymbol: 'FRw',
    currencyName: 'Rwandan Franc',
    regionHint: 'East Africa',
  },
] as const;

const COUNTRY_CODE_SET = new Set<string>(LAUNCH_MARKETS.map((m) => m.countryCode));
const CURRENCY_CODE_SET = new Set<string>(LAUNCH_MARKETS.map((m) => m.currency));

export function normalizeCountryCode(raw: unknown): LaunchCountryCode | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return COUNTRY_CODE_SET.has(upper) ? (upper as LaunchCountryCode) : null;
}

export function normalizePreferredCurrency(raw: unknown): LaunchCurrencyCode | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return CURRENCY_CODE_SET.has(upper) ? (upper as LaunchCurrencyCode) : null;
}

export function getMarketByCountry(code?: string | null): LaunchMarket | null {
  const normalized = normalizeCountryCode(code);
  if (!normalized) return null;
  return LAUNCH_MARKETS.find((m) => m.countryCode === normalized) ?? null;
}

export function getMarketByCurrency(currency?: string | null): LaunchMarket | null {
  const normalized = normalizePreferredCurrency(currency);
  if (!normalized) return null;
  return LAUNCH_MARKETS.find((m) => m.currency === normalized) ?? null;
}
