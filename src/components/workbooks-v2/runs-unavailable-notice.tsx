"use client";

import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { ACCESS_QUERY_KEY, type AccessState } from "@/lib/access";

export const RUNS_UNAVAILABLE_NOTICE =
  "Finding emails, phone numbers and company data isn’t available yet. You can build, import, edit and export workbooks. Your existing workbooks under Waterfall still run as before.";

/**
 * Says beforehand that runs which spend Data Credits can't start yet, where the API says so, instead of leaving a person
 * to find out from a refusal after setting a column up. Shows nothing while that is unknown.
 */
export function RunsUnavailableNotice() {
  const { data } = useQuery<AccessState>({ queryKey: ACCESS_QUERY_KEY, enabled: false });
  if (data?.workbookRunsAvailable !== false) return null;
  return <Alert variant="default">{RUNS_UNAVAILABLE_NOTICE}</Alert>;
}
