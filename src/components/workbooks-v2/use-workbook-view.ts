import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { EMPTY_VIEW, SEARCH_DELAY_MS, useViewsApi, viewChanged, viewsKey, type RowFilter, type RowSort, type SavedView, type ViewSettings } from "@/lib/workbooks-v2-view";

interface Draft extends ViewSettings {
  workbookId: string;
  /** The saved view these settings were read from, or null for none. */
  viewId: string | null;
  search: string;
  /** Without a saved view: columns this person showed or hid, where they can't save that on the column. */
  local: Record<string, boolean>;
}

const fresh = (workbookId: string): Draft => ({ workbookId, viewId: null, ...EMPTY_VIEW, search: "", local: {} });

/**
 * What the grid is showing (WB2-072): a saved view or none, with whatever was changed on top of it, and the search.
 * `viewId` is kept by the page, in its address, so that a view is still chosen after a reload.
 */
export function useWorkbookView(workbookId: string, columns: WorkbookColumn[], address: string | null, onViewId: (viewId: string | null) => void) {
  const api = useViewsApi();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const views = useQuery({ ...authQueryOptions, queryKey: viewsKey(workbookId), queryFn: () => api.list(workbookId), enabled: authReady });
  const [state, setState] = useState<Draft>(() => fresh(workbookId));
  const draft = state.workbookId === workbookId ? state : fresh(workbookId);
  // The page's address changes a moment after it is asked to. Until it does, the view asked for is the chosen one, so
  // that Save, Rename and Delete never act on the view just left.
  const [asked, setAsked] = useState<{ workbookId: string; from: string | null; to: string | null } | null>(null);
  const pending = asked !== null && asked.workbookId === workbookId && asked.from === address;
  const viewId = pending ? asked.to : address;
  useEffect(() => {
    if (asked && !pending) setAsked(null);
  }, [asked, pending]);
  const choose = useCallback(
    (to: string | null) => {
      setAsked({ workbookId, from: address, to });
      onViewId(to);
    },
    [workbookId, address, onViewId]
  );
  const saved = views.data?.find((v) => v.id === viewId);

  // The chosen view's settings are read into the draft once, when it is chosen or first loaded.
  useEffect(() => {
    if (draft.viewId === viewId && state.workbookId === workbookId) return;
    if (viewId === null) return setState((s) => ({ ...(s.workbookId === workbookId ? s : fresh(workbookId)), ...EMPTY_VIEW, viewId: null }));
    if (saved) return setState((s) => ({ ...(s.workbookId === workbookId ? s : fresh(workbookId)), filters: saved.filters, sorts: saved.sorts, hiddenColumns: saved.hiddenColumns, viewId }));
    // Deleted, or another workbook's.
    if (views.data) choose(null);
  }, [workbookId, viewId, saved, views.data, draft.viewId, state.workbookId, choose]);

  /** False while a chosen view is still on its way, so rows are not asked for without its filters. */
  const ready = viewId === null || draft.viewId === viewId || views.isError;

  const [search, setSearch] = useState(draft.search);
  useEffect(() => setSearch(""), [workbookId]);
  useEffect(() => {
    if (search === draft.search) return;
    const timer = setTimeout(() => setState((s) => ({ ...(s.workbookId === workbookId ? s : fresh(workbookId)), search })), search ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [search, draft.search, workbookId]);

  const query = useMemo(() => ({ filters: draft.filters, sorts: draft.sorts, search: draft.search }), [draft.filters, draft.sorts, draft.search]);

  const hidden = useMemo(() => {
    if (draft.viewId) return new Set(draft.hiddenColumns);
    return new Set(columns.filter((c) => draft.local[c.id] ?? c.hidden).map((c) => c.id));
  }, [draft.viewId, draft.hiddenColumns, draft.local, columns]);

  const edit = useCallback((patch: (s: Draft) => Partial<Draft>) => setState((s) => {
    const current = s.workbookId === workbookId ? s : fresh(workbookId);
    return { ...current, ...patch(current) };
  }), [workbookId]);
  const setFilters = useCallback((filters: RowFilter[]) => edit(() => ({ filters })), [edit]);
  const setSorts = useCallback((sorts: RowSort[]) => edit(() => ({ sorts })), [edit]);
  /** In a saved view: part of the view's unsaved changes. Without one: for this person, until saved on the column. */
  const setHidden = useCallback(
    (columnId: string, hide: boolean) =>
      edit((s) => (s.viewId ? { hiddenColumns: hide ? Array.from(new Set([...s.hiddenColumns, columnId])) : s.hiddenColumns.filter((id) => id !== columnId) } : { local: { ...s.local, [columnId]: hide } })),
    [edit]
  );
  const forgetHidden = useCallback((columnId: string) => edit((s) => ({ local: Object.fromEntries(Object.entries(s.local).filter(([id]) => id !== columnId)) })), [edit]);

  const settings: ViewSettings = { filters: draft.filters, sorts: draft.sorts, hiddenColumns: Array.from(hidden) };
  const put = (view: SavedView) =>
    client.setQueryData<SavedView[]>(viewsKey(workbookId), (list = []) => (list.some((v) => v.id === view.id) ? list.map((v) => (v.id === view.id ? view : v)) : [...list, view]));

  return {
    ready,
    query,
    hidden,
    search,
    setSearch,
    setFilters,
    setSorts,
    setHidden,
    forgetHidden,
    views: views.data ?? [],
    viewsError: views.error,
    retryViews: () => void views.refetch(),
    selected: saved ?? null,
    changed: Boolean(saved && draft.viewId === saved.id && viewChanged(settings, saved)),
    choose,
    /** Puts the chosen view back as saved. */
    revert: () => saved && edit(() => ({ filters: saved.filters, sorts: saved.sorts, hiddenColumns: saved.hiddenColumns })),
    async saveAs(name: string, key: string) {
      const view = await api.create(workbookId, { name, ...settings }, key);
      put(view);
      edit(() => ({ viewId: view.id, filters: view.filters, sorts: view.sorts, hiddenColumns: view.hiddenColumns }));
      choose(view.id);
    },
    async save() {
      if (saved) put(await api.update(workbookId, saved.id, settings));
    },
    async rename(name: string) {
      if (saved) put(await api.update(workbookId, saved.id, { name }));
    },
    async remove() {
      if (!saved) return;
      await api.remove(workbookId, saved.id);
      choose(null);
      client.setQueryData<SavedView[]>(viewsKey(workbookId), (list = []) => list.filter((v) => v.id !== saved.id));
    },
  };
}
export type WorkbookView = ReturnType<typeof useWorkbookView>;
