"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  PHONE_COUNTRIES,
  composePhoneE164,
  type PhoneCountry,
} from "@/lib/phone";
import { cn } from "@/lib/utils";

export function PhoneCountryField({
  name = "phone",
  dataField,
  defaultCountry = "MX",
  autoFocus,
  label,
  className,
}: {
  name?: string;
  dataField: string;
  defaultCountry?: PhoneCountry;
  autoFocus?: boolean;
  label?: string;
  className?: string;
}) {
  const [country, setCountry] = useState<PhoneCountry>(defaultCountry);
  const [national, setNational] = useState("");
  const meta = useMemo(
    () => PHONE_COUNTRIES.find((item) => item.code === country) ?? PHONE_COUNTRIES[0],
    [country],
  );
  const e164 = composePhoneE164(country, national);

  return (
    <div className={cn("phone-country-field", className)}>
      {label ? <span className="field-label">{label}</span> : null}
      <div className="phone-country-row">
        <select
          className="phone-country-select"
          data-field={`${dataField}-country`}
          aria-label="Country code"
          value={country}
          onChange={(event) => setCountry(event.target.value as PhoneCountry)}
        >
          {PHONE_COUNTRIES.map((item) => (
            <option key={item.code} value={item.code}>
              {item.code} +{item.dial}
            </option>
          ))}
        </select>
        <Input
          data-field={dataField}
          inputMode="numeric"
          autoComplete="tel-national"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder={meta.placeholder}
          value={national}
          maxLength={meta.nationalLength + 4}
          onChange={(event) => setNational(event.target.value.replace(/\D/g, "").slice(0, meta.nationalLength))}
        />
      </div>
      {/* Submitted value for FormData / fetch bodies */}
      <input type="hidden" name={name} value={e164} data-field={`${dataField}-e164`} />
    </div>
  );
}
