"use client";

import { useMemo } from "react";
import { Combobox } from "@/components/ui/combobox";
import type { CountryItem } from "@/lib/regional-brief";

// ── Standard NAICS Sectors ─────────────────────────────────────────────────────
export const NAICS_SECTORS = [
  { code: "11", name: "Agriculture, Forestry, Fishing & Hunting" },
  { code: "21", name: "Mining, Quarrying, and Oil and Gas Extraction" },
  { code: "22", name: "Utilities" },
  { code: "23", name: "Construction" },
  { code: "31-33", name: "Manufacturing" },
  { code: "42", name: "Wholesale Trade" },
  { code: "44-45", name: "Retail Trade" },
  { code: "48-49", name: "Transportation and Warehousing" },
  { code: "51", name: "Information & Technology / Software / Publishing" },
  { code: "52", name: "Finance and Insurance" },
  { code: "53", name: "Real Estate and Rental and Leasing" },
  { code: "54", name: "Professional, Scientific, and Technical Services" },
  { code: "55", name: "Management of Companies and Enterprises" },
  { code: "56", name: "Administrative and Support / Waste Management" },
  { code: "61", name: "Educational Services" },
  { code: "62", name: "Health Care and Social Assistance" },
  { code: "71", name: "Arts, Entertainment, and Recreation" },
  { code: "72", name: "Accommodation and Food Services" },
  { code: "81", name: "Other Services (except Public Administration)" },
  { code: "92", name: "Public Administration / Government" },
];

const SECTOR_OPTIONS = NAICS_SECTORS.map((s) => ({ value: s.code, label: s.name, detail: `NAICS ${s.code}` }));

export function CountryCombobox({
  countries,
  value,
  onChange,
  className,
  compact = false,
}: {
  countries: CountryItem[];
  value: string;
  onChange: (isoCode: string) => void;
  className?: string;
  compact?: boolean;
}) {
  const options = useMemo(
    () => countries.map((c) => ({ value: c.isoCode, label: c.name, detail: `${c.isoCode} · ${c.isoAlpha3}` })),
    [countries]
  );
  const code = value.toUpperCase();
  const match = countries.find((c) => c.isoCode.toUpperCase() === code || c.isoAlpha3.toUpperCase() === code);
  return (
    <Combobox
      aria-label="Target Country"
      className={className}
      compact={compact}
      options={options}
      value={match?.isoCode ?? value}
      selected={value && !match ? { value, label: value } : null}
      onChange={onChange}
      placeholder="Select country"
      searchPlaceholder="Search countries or codes"
      emptyText="No matching countries."
    />
  );
}

export function IndustryCombobox({
  value,
  onChange,
  className,
  compact = false,
}: {
  value: string;
  onChange: (sectorCode: string) => void;
  className?: string;
  compact?: boolean;
}) {
  const match = NAICS_SECTORS.find((s) => s.code === value || s.name.toLowerCase() === value.toLowerCase());
  return (
    <Combobox
      aria-label="Target Industry Sector"
      className={className}
      compact={compact}
      options={SECTOR_OPTIONS}
      value={match?.code ?? value}
      selected={value && !match ? { value, label: value } : null}
      onChange={onChange}
      placeholder="Select industry sector"
      searchPlaceholder="Search industry sectors"
      emptyText="No matching sectors."
    />
  );
}
