import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TamListPage from "./page";

const mockList = vi.fn();
const mockCreate = vi.fn();
const mockIcpGet = vi.fn();

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  useAuthReady: () => true,
}));

vi.mock("@/lib/tam", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tam")>()),
  useTamApi: () => ({ list: mockList, create: mockCreate }),
}));

vi.mock("@/lib/icp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/icp")>()),
  useIcpApi: () => ({ get: mockIcpGet }),
}));

vi.mock("@/components/tam/market-intelligence-suggestions", () => ({
  MarketIntelligenceSuggestions: () => null,
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TamListPage />
    </QueryClientProvider>
  );
}

async function openDialog(name: string) {
  fireEvent.click((await screen.findAllByRole("button", { name: /New TAM/ }))[0]!);
  fireEvent.change(screen.getByPlaceholderText(/Mid-market SaaS/), { target: { value: name } });
}

describe("TamListPage: New TAM", () => {
  beforeEach(() => {
    mockList.mockResolvedValue({ data: [] });
    mockCreate.mockResolvedValue({ data: { id: "tam-1" } });
    mockIcpGet.mockResolvedValue({
      config: { industries: ["SaaS", "Software"], countries: ["US", "CA", "UK"], minEmployees: 11, maxEmployees: 200 },
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("sizes the market from the ICP by default", async () => {
    renderPage();
    await openDialog("Whole market");
    fireEvent.click(screen.getByRole("button", { name: "Create TAM" }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith({ name: "Whole market" }));
  });

  it("sizes one territory: chosen countries, with industry and size taken from the ICP", async () => {
    renderPage();
    await openDialog("Europe");
    fireEvent.click(screen.getByRole("button", { name: /Choose countries/ }));

    // Industry and size come over from the ICP; countries start empty so each rep picks their own.
    await screen.findByRole("button", { name: "SaaS", pressed: true });
    expect((screen.getByLabelText("Min employees") as HTMLInputElement).value).toBe("11");
    expect((screen.getByLabelText("Max employees") as HTMLInputElement).value).toBe("200");
    const create = screen.getByRole("button", { name: "Create TAM" });
    expect((create as HTMLButtonElement).disabled).toBe(true);

    for (const country of ["United Kingdom", "Germany", "France", "Netherlands", "Spain"]) {
      fireEvent.click(screen.getByRole("button", { name: country }));
    }
    fireEvent.change(screen.getByLabelText("Max employees"), { target: { value: "250" } });
    fireEvent.click(create);

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith({
        name: "Europe",
        filterConfig: {
          countries: ["GB", "DE", "FR", "NL", "ES"],
          industries: ["SaaS", "Software"],
          minEmployees: 11,
          maxEmployees: 250,
        },
      })
    );
  });

  it("refuses a size range that ends below where it starts", async () => {
    renderPage();
    await openDialog("Bad");
    fireEvent.click(screen.getByRole("button", { name: /Choose countries/ }));
    await screen.findByRole("button", { name: "SaaS", pressed: true });
    fireEvent.click(screen.getByRole("button", { name: "Canada" }));
    fireEvent.change(screen.getByLabelText("Max employees"), { target: { value: "5" } });
    expect((screen.getByRole("button", { name: "Create TAM" }) as HTMLButtonElement).disabled).toBe(true);
    screen.getByText(/can.t be smaller than/);
  });
});
