import { describe, expect, it, vi } from "vitest";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("./api-client", async (orig) => ({
  ...(await orig<typeof import("./api-client")>()),
  useApiFetch: () => apiFetch,
}));
import { useEnrichmentApi } from "./enrichment";

const prospect = { fullName: "A B" } as never;

describe("enrichProspect", () => {
  it("sends bypassPhoneGate when asked", async () => {
    apiFetch.mockResolvedValue({});
    await useEnrichmentApi().enrichProspect("p1", prospect, ["phone"], { bypassPhoneGate: true });
    const body = JSON.parse(apiFetch.mock.calls[0][1].body);
    expect(body.bypassPhoneGate).toBe(true);
    expect(body.fields).toEqual(["phone"]);
  });

  it("omits bypassPhoneGate by default", async () => {
    apiFetch.mockResolvedValue({});
    await useEnrichmentApi().enrichProspect("p1", prospect, ["phone"]);
    const body = JSON.parse(apiFetch.mock.calls[1][1].body);
    expect(body.bypassPhoneGate).toBeUndefined();
  });
});
