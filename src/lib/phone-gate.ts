import type { FieldResult } from "@/types/api";

export type PhoneSkip =
  | { phoneGate: { leadScore: number; gate: number } }
  | { phoneSkipReason: string }
  | null;

/** Interprets a phone result skipped by the phone gate; null for any other result. */
export function parsePhoneSkip(result: FieldResult | undefined): PhoneSkip {
  if (!result || result.provider !== "phone-gate" || result.validationStatus !== "skipped") return null;
  const d = (result.valueJson ?? {}) as { reason?: string; leadScore?: number; gate?: number };
  if (d.gate != null && d.leadScore != null) return { phoneGate: { leadScore: d.leadScore, gate: d.gate } };
  return { phoneSkipReason: d.reason ?? "Phone lookup skipped" };
}
