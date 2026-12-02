import { COMPANY_SIZE_BUCKETS, EMPTY_FILTER_DRAFT, type FilterDraft } from "@/lib/search-constants";

/**
 * The filters a search actually ran with, as the API echoes them back (including any the API
 * inferred from typed text), mapped onto the filter controls. Returns the updated draft, or null
 * when nothing changes.
 *
 * Some API fields have no control of their own and are mapped: a single `industry` joins the
 * `industries` list, `employeeBuckets` are `companySizes`, and a `minEmployees`/`maxEmployees`
 * range selects every size bucket it overlaps. Without this, "fintech companies with 50-200
 * employees" ran correctly but showed no industry or headcount in the filters.
 */
export function mergeServerFilters(draft: FilterDraft, parsed: Record<string, unknown>): FilterDraft | null {
  const next: FilterDraft = { ...draft };
  let changed = false;

  const setList = (key: "industries" | "companySizes", values: string[]) => {
    const curr = next[key];
    if (values.length && (values.length !== curr.length || !values.every((v) => curr.includes(v)))) {
      next[key] = [...values];
      changed = true;
    }
  };

  for (const [key, val] of Object.entries(parsed)) {
    if (val == null) continue;

    if (key === "employeeBuckets" && Array.isArray(val)) {
      setList("companySizes", val.map(String));
      continue;
    }
    if (key === "industry" && typeof val === "string" && val.trim()) {
      if (!next.industries.includes(val.trim())) setList("industries", [...next.industries, val.trim()]);
      continue;
    }
    if (key === "minEmployees" || key === "maxEmployees") continue; // handled below as a range

    if (!(key in EMPTY_FILTER_DRAFT)) continue;
    const frontendKey = key as keyof FilterDraft;
    const defaultValue = EMPTY_FILTER_DRAFT[frontendKey];
    if (Array.isArray(defaultValue)) {
      if (Array.isArray(val) && (frontendKey === "industries" || frontendKey === "companySizes")) setList(frontendKey, val.map(String));
      else if (Array.isArray(val)) {
        const curr = next[frontendKey] as string[];
        if (val.length !== curr.length || !val.every((item) => curr.includes(String(item)))) {
          (next as Record<string, unknown>)[frontendKey] = val.map(String);
          changed = true;
        }
      }
      continue;
    }
    const normalized = typeof defaultValue === "boolean" ? Boolean(val) : String(val);
    if (next[frontendKey] !== normalized) {
      (next as Record<string, unknown>)[frontendKey] = normalized;
      changed = true;
    }
  }

  const min = typeof parsed.minEmployees === "number" ? parsed.minEmployees : undefined;
  const max = typeof parsed.maxEmployees === "number" ? parsed.maxEmployees : undefined;
  if ((min != null || max != null) && !next.companySizes.length) {
    const lo = min ?? 0;
    const hi = max ?? Number.POSITIVE_INFINITY;
    const buckets = COMPANY_SIZE_BUCKETS.filter((b) => b.min <= hi && (b.max ?? Number.POSITIVE_INFINITY) >= lo).map((b) => b.value);
    setList("companySizes", buckets);
  }

  return changed ? next : null;
}
