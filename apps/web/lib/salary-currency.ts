import { SALARY_CURRENCIES, type SalaryCurrency } from "@sazon/screening";

export const SALARY_CURRENCY_OPTIONS: {
  code: SalaryCurrency;
  flag: string;
  label: string;
}[] = [
  { code: "USD", flag: "🇺🇸", label: "USD" },
  { code: "EUR", flag: "🇪🇺", label: "EUR" },
  { code: "MXN", flag: "🇲🇽", label: "MXN" },
  { code: "ARS", flag: "🇦🇷", label: "ARS" },
  { code: "COL", flag: "🇨🇴", label: "COL" },
];

export function salaryCurrencyOption(code: string | undefined) {
  return SALARY_CURRENCY_OPTIONS.find((item) => item.code === code);
}

export { SALARY_CURRENCIES };
