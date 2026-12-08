import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkbooksPage from "./page";
import type { EnrichmentWorkbook, WorkbookColumn, WorkbookRun, WorkbookRunRow } from "@/types/api";

const mockSearchParams = vi.fn(() => new URLSearchParams());
vi.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams(),
}));

const mockList = vi.fn();
const mockListRuns = vi.fn();
const mockListMembers = vi.fn();
vi.mock("@/lib/workbooks", () => ({
  WORKBOOKS_QUERY_KEY: ["workbooks"],
  workbookRunsQueryKey: (id: string) => ["workbooks", id, "runs"],
  useWorkbooksApi: () => ({
    list: mockList,
    listRuns: mockListRuns,
    listMembers: mockListMembers,
    get: vi.fn(),
    getRun: vi.fn(),
    activate: vi.fn(),
    pauseRun: vi.fn(),
    resumeRun: vi.fn(),
    rerunFailed: vi.fn(),
    create: vi.fn(),
    startRun: vi.fn(),
  }),
}));

const mockColumnsList = vi.fn();
const mockColumnsCreate = vi.fn();
const mockColumnsRemove = vi.fn();
const mockGetRunRows = vi.fn();
vi.mock("@/lib/workbook-columns", () => ({
  workbookColumnsQueryKey: (id: string) => ["workbooks", id, "columns"],
  workbookRunRowsQueryKey: (id: string, runId: string) => ["workbooks", id, "runs", runId, "rows"],
  useWorkbookColumnsApi: () => ({
    list: mockColumnsList,
    create: mockColumnsCreate,
    remove: mockColumnsRemove,
    getRunRows: mockGetRunRows,
  }),
}));

const mockListLists = vi.fn();
const mockPermissions = vi.fn(() => ({ canEdit: true, canRun: true, known: true }));
vi.mock("@/lib/workbook-permissions", () => ({ useWorkbookPermissions: () => mockPermissions() }));

vi.mock("@/lib/enrichment", () => ({
  useEnrichmentApi: () => ({ listLists: mockListLists }),
}));

const DRAFT_WORKBOOK: EnrichmentWorkbook = {
  id: "wb-1",
  workspaceId: "ws-1",
  name: "Test Workbook",
  fields: ["company", "email"],
  emailQualityThreshold: null,
  budgetCreditsPerRun: null,
  status: "draft",
  activatedAt: null,
  resultListId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACTIVE_WORKBOOK: EnrichmentWorkbook = {
  ...DRAFT_WORKBOOK,
  status: "active",
  activatedAt: "2026-01-02T00:00:00.000Z",
  resultListId: "list-1",
};

const NO_RUNS: { data: WorkbookRun[]; total: number } = { data: [], total: 0 };

const RUN: WorkbookRun = {
  id: "run-1",
  workbookId: "wb-1",
  workspaceId: "ws-1",
  listId: "list-1",
  mode: "sample",
  targetProspectIds: ["p1"],
  batchId: null,
  status: "completed",
  totalRows: 1,
  processedRows: 1,
  succeededRows: 1,
  failedRows: 0,
  creditsBudget: null,
  creditsUsed: 1,
  rerunOfRunId: null,
  errorMessage: null,
  queuedAt: "2026-01-01T00:00:00.000Z",
  startedAt: "2026-01-01T00:00:00.000Z",
  pausedAt: null,
  completedAt: "2026-01-01T00:00:00.000Z",
};

const COLUMN: WorkbookColumn = {
  id: "col-1",
  workspaceId: "ws-1",
  workbookId: "wb-1",
  key: "summary",
  label: "Summary",
  columnType: "derived",
  config: { template: "{{company}} Inc" },
  orderIndex: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const RUN_ROW: WorkbookRunRow = {
  prospectId: "p1",
  fullName: "Ada Lovelace",
  companyName: "Acme",
  companyDomain: "acme.com",
  email: "ada@acme.com",
  phone: null,
  title: null,
  columns: { summary: { status: "succeeded", value: "Acme Inc", error: null } },
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <WorkbooksPage />
    </QueryClientProvider>
  );
}

describe("WorkbooksPage — flexible columns (ADI-12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams.mockReturnValue(new URLSearchParams());
    mockList.mockResolvedValue({ data: [ACTIVE_WORKBOOK], total: 1 });
    mockListRuns.mockResolvedValue({ data: [RUN], total: 1 });
    mockColumnsList.mockResolvedValue({ data: [COLUMN], total: 1 });
    mockGetRunRows.mockResolvedValue({ data: [RUN_ROW], total: 1 });
  });

  afterEach(() => cleanup());

  it("opens the columns dialog and lists existing flexible columns", async () => {
    renderPage();
    await screen.findByText("Test Workbook");

    fireEvent.click(screen.getByRole("button", { name: /column settings/i }));

    await waitFor(() => expect(mockColumnsList).toHaveBeenCalledWith("wb-1"));
    await screen.findByText("Summary");
    screen.getByText("summary");
  });

  it("creates a new derived column from the add-column form", async () => {
    mockColumnsCreate.mockResolvedValue({ ...COLUMN, id: "col-2", key: "new_col" });
    renderPage();
    await screen.findByText("Test Workbook");
    fireEvent.click(screen.getByRole("button", { name: /column settings/i }));
    await screen.findByText("Summary");

    fireEvent.click(screen.getByRole("button", { name: /add column/i }));
    await screen.findByRole("heading", { name: "Add column" });
    fireEvent.change(screen.getByLabelText(/key/i), { target: { value: "New Col" } });
    fireEvent.change(screen.getByLabelText(/label/i), { target: { value: "New Column" } });
    fireEvent.change(screen.getByLabelText(/template/i), { target: { value: "{{company}} v2" } });

    // The trigger button and the dialog's submit button share the exact label "Add Column" —
    // the submit button is the one rendered last (dialogs portal-append to document.body in order).
    const addColumnButtons = screen.getAllByRole("button", { name: "Add column" });
    fireEvent.click(addColumnButtons[addColumnButtons.length - 1]!);

    await waitFor(() =>
      expect(mockColumnsCreate).toHaveBeenCalledWith("wb-1", {
        key: "new_col",
        label: "New Column",
        columnType: "derived",
        template: "{{company}} v2",
      })
    );
  });

  it("deletes a column", async () => {
    mockColumnsRemove.mockResolvedValue(undefined);
    renderPage();
    await screen.findByText("Test Workbook");
    fireEvent.click(screen.getByRole("button", { name: /column settings/i }));
    await screen.findByText("Summary");

    const deleteButtons = screen.getAllByRole("button", { name: "" });
    const trashButton = deleteButtons.find((b) => b.querySelector("svg"));
    fireEvent.click(trashButton!);

    await waitFor(() => expect(mockColumnsRemove).toHaveBeenCalledWith("wb-1", "col-1"));
  });

  it("shows View Grid for a run with processed rows, and the grid merges fixed + flexible column data", async () => {
    renderPage();
    await screen.findByText("Test Workbook");

    fireEvent.click(screen.getByRole("button", { name: /^runs$/i }));
    await screen.findByText(/sample/i);

    const viewGridButton = await screen.findByRole("button", { name: /view grid/i });
    fireEvent.click(viewGridButton);

    await waitFor(() => expect(mockGetRunRows).toHaveBeenCalledWith("wb-1", "run-1"));
    await screen.findByText("Ada Lovelace");
    screen.getByText("ada@acme.com");
    screen.getByText("Acme Inc");
  });

  it("does not show View Grid for a run with zero processed rows", async () => {
    mockListRuns.mockResolvedValue({ data: [{ ...RUN, processedRows: 0, status: "queued" }], total: 1 });
    renderPage();
    await screen.findByText("Test Workbook");

    fireEvent.click(screen.getByRole("button", { name: /^runs$/i }));
    await screen.findByText(/sample/i);

    expect(screen.queryByRole("button", { name: /view grid/i })).toBeNull();
  });
});

describe("WorkbooksPage — activation results list (ADI-13)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams.mockReturnValue(new URLSearchParams());
    mockListRuns.mockResolvedValue(NO_RUNS);
  });

  afterEach(() => cleanup());

  it("does not show a results-list link for a draft workbook", async () => {
    mockList.mockResolvedValue({ data: [DRAFT_WORKBOOK], total: 1 });
    renderPage();
    await screen.findByText("Test Workbook");

    fireEvent.click(screen.getByRole("button", { name: /^runs$/i }));
    await screen.findByText(/this workbook is a draft/i);

    expect(screen.queryByRole("link", { name: /view results list/i })).toBeNull();
  });

  it("shows a link to the linked results list once the workbook is active", async () => {
    mockList.mockResolvedValue({ data: [ACTIVE_WORKBOOK], total: 1 });
    renderPage();
    await screen.findByText("Test Workbook");

    fireEvent.click(screen.getByRole("button", { name: /^runs$/i }));

    const link = await screen.findByRole("link", { name: /view results list/i });
    expect(link.getAttribute("href")).toBe("/lists/list-1");
  });
});

describe("WorkbooksPage — Discover-to-workbook prefill (ADI-15)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // vi.clearAllMocks() clears call history, not mockReturnValue overrides — without this,
    // a prior test's mockSearchParams.mockReturnValue(...) leaks into later tests and makes
    // this describe block's tests order-dependent.
    mockSearchParams.mockReturnValue(new URLSearchParams());
    mockListRuns.mockResolvedValue(NO_RUNS);
    mockColumnsList.mockResolvedValue({ data: [], total: 0 });
    mockGetRunRows.mockResolvedValue({ data: [], total: 0 });
    mockListLists.mockResolvedValue({ data: [{ id: "list-1", name: "Discover selection" }] });
    mockListMembers.mockResolvedValue([]);
  });

  afterEach(() => cleanup());

  it("auto-opens Start Run pre-filled with the carried list + rows when exactly one workbook exists", async () => {
    mockSearchParams.mockReturnValue(new URLSearchParams("listId=list-1&prospectIds=p1,p2"));
    mockList.mockResolvedValue({ data: [ACTIVE_WORKBOOK], total: 1 });
    renderPage();

    await screen.findByText("Start Workbook Run");
    await waitFor(() => {
      const [targetListSelect, modeSelect] = screen.getAllByRole("combobox") as HTMLSelectElement[];
      expect(targetListSelect.value).toBe("list-1");
      expect(modeSelect.value).toBe("selected");
    });
  });

  it("shows a banner instead of auto-opening when more than one workbook exists", async () => {
    mockSearchParams.mockReturnValue(new URLSearchParams("listId=list-1&prospectIds=p1,p2"));
    mockList.mockResolvedValue({
      data: [ACTIVE_WORKBOOK, { ...ACTIVE_WORKBOOK, id: "wb-2", name: "Second Workbook" }],
      total: 2,
    });
    renderPage();

    await screen.findByText(/2 prospects from discover/i);
    expect(screen.queryByText("Start Workbook Run")).toBeNull();
  });

  it("does not show the prefill banner or auto-open when no prefill params are present", async () => {
    mockSearchParams.mockReturnValue(new URLSearchParams());
    mockList.mockResolvedValue({ data: [ACTIVE_WORKBOOK], total: 1 });
    renderPage();

    await screen.findByText("Test Workbook");
    expect(screen.queryByText(/prospects from discover/i)).toBeNull();
    // Small wait to ensure dialog doesn't open
    await new Promise(r => setTimeout(r, 100));
    expect(screen.queryByText("Start Workbook Run")).toBeNull();
  });
});
describe("WorkbooksPage once Workbooks V2 is on", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue({ data: [ACTIVE_WORKBOOK, { ...DRAFT_WORKBOOK, id: "wb-2", name: "Draft one" }], total: 2 });
    mockListRuns.mockResolvedValue({ data: [{ ...RUN, status: "paused", failedRows: 2, processedRows: 3 }], total: 1 });
    mockColumnsList.mockResolvedValue({ data: [], total: 0 });
  });
  afterEach(() => cleanup());

  it("is read only, and points to the archive", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(["access"], { status: "active", features: { workbooks_v2: true }, request: null });
    render(
      <QueryClientProvider client={client}>
        <WorkbooksPage />
      </QueryClientProvider>
    );
    expect((await screen.findByRole("link", { name: /convert one to a new workbook/i })).getAttribute("href")).toBe("/enrichment/workbooks-v2?tab=archived");
    expect(screen.queryByRole("button", { name: /new workbook|create workbook/i })).toBeNull();
    fireEvent.click((await screen.findAllByRole("button", { name: /^runs$/i }))[1]!);
    await screen.findByRole("button", { name: /view grid/i });
    expect(screen.queryByRole("button", { name: /^run$|resume|rerun|allow full runs/i })).toBeNull();
  });

  it("stays editable in the open beta, where having V2 archives nothing", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(["access"], { status: "active", features: { workbooks_v2: true }, legacyWorkbooksArchived: false, request: null });
    render(
      <QueryClientProvider client={client}>
        <WorkbooksPage />
      </QueryClientProvider>
    );
    fireEvent.click((await screen.findAllByRole("button", { name: /^runs$/i }))[1]!);
    expect(await screen.findByRole("button", { name: /resume/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /convert one to a new workbook/i })).toBeNull();
  });
});

describe("WorkbooksPage — runs without the run permission (WB2-112)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams.mockReturnValue(new URLSearchParams());
    mockList.mockResolvedValue({ data: [ACTIVE_WORKBOOK], total: 1 });
    mockListRuns.mockResolvedValue({ data: [{ ...RUN, status: "paused", failedRows: 1 }, { ...RUN, id: "run-2", status: "partial", failedRows: 1 }], total: 2 });
  });
  afterEach(() => cleanup());

  const openRuns = async () => {
    renderPage();
    await screen.findByText("Test Workbook");
    fireEvent.click(screen.getByRole("button", { name: /^runs$/i }));
    await screen.findAllByRole("button", { name: /view grid/i });
  };
  const spending = () => [/^run$/i, /resume/i, /rerun \d+ failed/i].flatMap((name) => screen.queryAllByRole("button", { name }));

  it("offers starting, resuming and re-running to someone who may run", async () => {
    mockPermissions.mockReturnValue({ canEdit: true, canRun: true, known: true });
    await openRuns();
    expect(spending().length).toBeGreaterThanOrEqual(3);
  });

  it("shows the runs and says why, offering none of those, to someone who may not", async () => {
    mockPermissions.mockReturnValue({ canEdit: true, canRun: false, known: true });
    await openRuns();
    expect(spending()).toEqual([]);
    screen.getByText(/needs permission to run enrichment/);
  });
});
