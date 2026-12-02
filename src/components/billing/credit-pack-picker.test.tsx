import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreditPackPicker } from "./credit-pack-picker";

const getConfig = vi.fn();
const createOrder = vi.fn();
const verifyPayment = vi.fn();
const openCheckout = vi.fn();
vi.mock("@/lib/billing", () => ({
  useBillingApi: () => ({ getConfig, createOrder, verifyPayment }),
  openRazorpayCheckout: (...a: unknown[]) => openCheckout(...a),
}));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  useAuthReady: () => true,
}));

const PACKS = [
  { id: "starter", label: "Starter", credits: 1000, amountInr: 999 },
  { id: "growth", label: "Growth", credits: 5000, amountInr: 3999 },
];
const ORDER = { orderId: "order_1", amount: 399900, currency: "INR", keyId: "rzp_test", credits: 5000, packId: "growth", packLabel: "Growth" };
const PAID = { razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: "sig" };

function renderPicker(onPurchased = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CreditPackPicker onPurchased={onPurchased} />
    </QueryClientProvider>
  );
  return onPurchased;
}

describe("CreditPackPicker (PAPI-084)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getConfig.mockResolvedValue({ data: { razorpayEnabled: true, keyId: "rzp_test", packs: PACKS } });
    createOrder.mockResolvedValue({ data: ORDER });
  });
  afterEach(() => cleanup());

  it("lists the packs with credits and price", async () => {
    renderPicker();
    expect(await screen.findByRole("button", { name: /Buy Starter: 1,000 credits for ₹999/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Buy Growth: 5,000 credits for ₹3,999/ })).toBeTruthy();
  });

  it("opens Razorpay for the chosen pack, verifies the payment and reports the credits", async () => {
    openCheckout.mockImplementation(async (_order: unknown, opts: { onSuccess: (r: typeof PAID) => void }) => opts.onSuccess(PAID));
    verifyPayment.mockResolvedValue({ data: { status: "paid", credits: 5000 } });
    const onPurchased = renderPicker();
    fireEvent.click(await screen.findByRole("button", { name: /Buy Growth/ }));
    await waitFor(() => expect(createOrder).toHaveBeenCalledWith("growth"));
    expect(openCheckout.mock.calls[0]![0]).toEqual(ORDER);
    await waitFor(() => expect(verifyPayment).toHaveBeenCalledWith(PAID));
    expect(await screen.findByText(/Payment confirmed — 5,000 credits added/)).toBeTruthy();
    expect(onPurchased).toHaveBeenCalledWith(5000);
  });

  it("falls back to the webhook when verification fails", async () => {
    openCheckout.mockImplementation(async (_order: unknown, opts: { onSuccess: (r: typeof PAID) => void }) => opts.onSuccess(PAID));
    verifyPayment.mockRejectedValue(new Error("network"));
    const onPurchased = renderPicker();
    fireEvent.click(await screen.findByRole("button", { name: /Buy Growth/ }));
    expect(await screen.findByText(/credits will appear shortly/)).toBeTruthy();
    expect(onPurchased).toHaveBeenCalledWith(5000);
  });

  it("shows an error when checkout can't start, and buys nothing", async () => {
    createOrder.mockRejectedValue(new Error("razorpay not configured"));
    const onPurchased = renderPicker();
    fireEvent.click(await screen.findByRole("button", { name: /Buy Starter/ }));
    expect(await screen.findByText(/Couldn't start checkout/)).toBeTruthy();
    expect(openCheckout).not.toHaveBeenCalled();
    expect(onPurchased).not.toHaveBeenCalled();
  });

  it("says so when no packs are available", async () => {
    getConfig.mockResolvedValue({ data: { razorpayEnabled: false, keyId: null, packs: [] } });
    renderPicker();
    expect(await screen.findByText(/Credit packs are unavailable right now/)).toBeTruthy();
  });
});
