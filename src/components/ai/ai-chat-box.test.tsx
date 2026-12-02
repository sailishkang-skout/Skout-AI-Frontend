import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiChatBox } from "./ai-chat-box";
import type { ToolActionPreview } from "@/lib/ai-chat";

Element.prototype.scrollTo = () => {};

const mockChat = vi.fn();
const mockExecuteTool = vi.fn();

vi.mock("@/lib/ai-chat", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ai-chat")>("@/lib/ai-chat");
  return {
    ...actual,
    useAiChatApi: () => ({
      chat: mockChat,
      executeTool: mockExecuteTool,
      downloadExport: vi.fn(),
      createFromSteps: vi.fn(),
    }),
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

function renderBox() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AiChatBox />
    </QueryClientProvider>
  );
}

async function send(text: string) {
  fireEvent.click(screen.getByRole("button", { name: "Open AI assistant" }));
  fireEvent.change(screen.getByPlaceholderText("Message the assistant…"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
}

const PREVIEW: ToolActionPreview = {
  toolName: "enroll_list",
  scope: "Enroll 40 people from Q4 list into Outbound A",
  assumptions: [],
  affectedRecordCount: 40,
  creditCost: 0,
  externalSideEffects: ["Sends emails on the sequence schedule"],
  args: { listId: "l-1", sequenceId: "s-1" },
  previewId: "33333333-3333-4333-8333-333333333333",
};

describe("AiChatBox — R2 confirm a previewed action", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the server's preview and confirms it by previewId only", async () => {
    mockChat.mockResolvedValue({ reply: "Here is what would happen.", action: { type: "none" }, applied: false, toolPreview: PREVIEW });
    mockExecuteTool.mockResolvedValue({ result: { success: true }, applied: true });

    renderBox();
    await send("enroll my Q4 list");

    await waitFor(() => screen.getByText("Enroll 40 people from Q4 list into Outbound A"));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and run" }));

    await waitFor(() => expect(mockExecuteTool).toHaveBeenCalledWith(PREVIEW.previewId));
    await waitFor(() => screen.getByText("Done."));
  });

  it("offers no Confirm button for a preview without a previewId", async () => {
    const { previewId: _omit, ...unconfirmable } = PREVIEW;
    mockChat.mockResolvedValue({ reply: "Preview.", action: { type: "none" }, applied: false, toolPreview: unconfirmable });

    renderBox();
    await send("enroll my Q4 list");

    await waitFor(() => screen.getByText("Enroll 40 people from Q4 list into Outbound A"));
    expect(screen.queryByRole("button", { name: "Confirm and run" })).toBeNull();
    expect(mockExecuteTool).not.toHaveBeenCalled();
  });
});
