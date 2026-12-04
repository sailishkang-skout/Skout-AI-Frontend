import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationSettingsPage from "./page";

const { listPreferences, setPreference } = vi.hoisted(() => ({ listPreferences: vi.fn(), setPreference: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ useNotificationsApi: () => ({ listPreferences, setPreference, sendTest: vi.fn() }) }));
vi.mock("@/lib/calls", () => ({ useCallsApi: () => ({ setMyPhone: vi.fn() }) }));
vi.mock("@/lib/api-client", () => ({ useApiFetch: () => async () => ({ data: {} }), useAuthReady: () => true, formatQueryError: (_: unknown, fallback: string) => fallback }));
vi.mock("@/components/guides/guide-link", () => ({ GuideLink: () => null }));

const RUN = "workbook.run.finished";
function show(preferences: Array<{ type: string; channel: string }>) {
  listPreferences.mockResolvedValue({ data: preferences });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NotificationSettingsPage />
    </QueryClientProvider>
  );
}
const runRow = async () => {
  const select = screen.getByRole("combobox", { name: "Workbook run finished" }) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  return select;
};

describe("Notification settings: workbook run emails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setPreference.mockResolvedValue({ data: {} });
  });
  afterEach(() => cleanup());

  it("shows email on for someone who has chosen nothing, and offers only on or off", async () => {
    show([]);
    const select = await runRow();
    expect(select.value).toBe("both");
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["In-app only", "In-app + email"]);
    // Other types stay in-app until chosen.
    expect((screen.getByRole("combobox", { name: "Signal alert" }) as HTMLSelectElement).value).toBe("in_app");
  });

  it("turns the emails off and on again", async () => {
    show([]);
    fireEvent.change(await runRow(), { target: { value: "in_app" } });
    await waitFor(() => expect(setPreference).toHaveBeenCalledWith(RUN, "in_app"));
    cleanup();
    show([{ type: RUN, channel: "in_app" }]);
    const off = await runRow();
    expect(off.value).toBe("in_app");
    fireEvent.change(off, { target: { value: "both" } });
    await waitFor(() => expect(setPreference).toHaveBeenCalledWith(RUN, "both"));
  });

  it("follows the default for all types where the row has no choice of its own, as the API does", async () => {
    show([{ type: "*", channel: "in_app" }]);
    expect((await runRow()).value).toBe("in_app");
    cleanup();
    show([{ type: "*", channel: "in_app" }, { type: RUN, channel: "email" }]);
    expect((await runRow()).value).toBe("both");
  });
});
