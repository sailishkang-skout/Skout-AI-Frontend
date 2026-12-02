"use client";

import { AUTH_ENABLED, useAuthUserMenu } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronRight, PanelLeftClose, PanelLeftOpen, Search, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { useApiFetch, useAuthReady } from "@/lib/api-client";
import { CREDITS_QUERY_KEY, useEnrichmentApi, WORKSPACE_CURRENT_QUERY_KEY } from "@/lib/enrichment";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { useProductTourOptional } from "@/components/onboarding/product-tour-provider";
import { openCommandPalette } from "@/lib/command-palette-events";
import { useNavPrefetch } from "@/lib/nav-prefetch";
import {
  activeEntry,
  entryHref,
  filterNavGroups,
  footerNav,
  settingsNav,
  sidebarGroups,
  type NavGroup,
  type NavItem,
} from "./nav-config";
import { useNavAccess } from "./use-nav-access";

interface WorkspaceData {
  data: {
    id: string;
    name: string;
    slug: string;
    createdAt: string;
    balance: number | null;
  };
}

interface MeData {
  role?: string;
  permissions?: string[];
}

function SidebarLink({ item, active, rail, onNavigate }: { item: NavItem; active: boolean; rail?: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      href={entryHref(item)}
      onClick={onNavigate}
      data-tour={item.tourId}
      aria-current={active ? "page" : undefined}
      {...(rail ? { title: item.label, "aria-label": item.label } : {})}
      className={cn(
        "flex items-center rounded-md text-sm font-medium transition-colors",
        rail ? "h-9 w-full justify-center" : "gap-3 px-3 py-2",
        active ? "bg-selected text-selected-foreground" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      )}
    >
      {Icon && <Icon className={cn("h-4 w-4 shrink-0", active && "text-primary")} aria-hidden />}
      {!rail && <span className="truncate">{item.label}</span>}
    </Link>
  );
}

const COLLAPSED_GROUPS_KEY = "skout.sidebar.collapsedGroups";

/** Which nav groups the user has folded away, remembered per browser. */
function useCollapsedGroups() {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COLLAPSED_GROUPS_KEY) ?? "[]");
      if (Array.isArray(saved)) setCollapsed(saved.filter((v): v is string => typeof v === "string"));
    } catch {
      // Storage unavailable or corrupt: every group starts open.
    }
  }, []);
  const save = (next: string[]) => {
    try {
      localStorage.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify(next));
    } catch {
      // Not remembered; the change still applies for this visit.
    }
    return next;
  };
  const toggle = (label: string) =>
    setCollapsed((prev) => save(prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]));
  const expand = (label: string) =>
    setCollapsed((prev) => (prev.includes(label) ? save(prev.filter((l) => l !== label)) : prev));
  return { collapsed, toggle, expand };
}

function NavSection({
  groups,
  active,
  onNavigate,
  rail,
}: {
  groups: NavGroup[];
  active?: NavItem;
  onNavigate?: () => void;
  /** Collapsed sidebar: icons only, no group headings. */
  rail?: boolean;
}) {
  const pathname = usePathname();
  const tour = useProductTourOptional();
  const { collapsed, toggle, expand } = useCollapsedGroups();
  // Landing on a page reopens the group it lives in, so the active link is never hidden on arrival.
  const activeGroup = groups.find((group) => active && group.items.includes(active))?.label;
  useEffect(() => {
    if (activeGroup) expand(activeGroup);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup, pathname]);

  return (
    <>
      {groups.map((group, i) => {
        // Every group stays open during the product tour so its targets are visible.
        const open = rail || !collapsed.includes(group.label) || tour?.phase === "tour";
        return (
          <div key={group.label} className={cn("space-y-0.5", rail && i > 0 && "mt-2 border-t pt-2")}>
            {/* DM Serif Display has one weight, so a hairline stroke makes the heading bolder; the
                browser's synthetic bold smears it. */}
            {!rail && (
              <button
                type="button"
                onClick={() => toggle(group.label)}
                aria-expanded={open}
                className="group flex w-full items-center justify-between rounded-md px-3 pb-1 pt-4 text-left font-serif text-[21px] leading-tight text-selected-foreground transition-colors [-webkit-text-stroke:0.4px_currentColor] hover:text-foreground"
              >
                <span>{group.label}</span>
                <ChevronRight
                  className={cn(
                    "h-3.5 w-3.5 shrink-0 opacity-0 transition-[transform,opacity] group-hover:opacity-100 group-focus-visible:opacity-100",
                    open && "rotate-90",
                    !open && "opacity-100"
                  )}
                  aria-hidden
                />
              </button>
            )}
            {open && group.items.map((item) => <SidebarLink key={item.label} item={item} active={item === active} rail={rail} onNavigate={onNavigate} />)}
          </div>
        );
      })}
    </>
  );
}

/** The app path of the sidebar link an event came from, without the /app base path. */
function navHref(target: EventTarget): string {
  const href = target instanceof Element ? target.closest("a")?.getAttribute("href") : null;
  return href ? href.replace(/^\/app(?=\/)/, "") : "";
}

export function SidebarPanel({
  className,
  onNavigate,
  onClose,
  collapsed = false,
  onToggleCollapsed,
}: {
  className?: string;
  onNavigate?: () => void;
  onClose?: () => void;
  /** Desktop only: shrink to an icon rail. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const pathname = usePathname();
  const access = useNavAccess();
  const prefetch = useNavPrefetch();
  const groups = filterNavGroups(sidebarGroups, access);
  const active = activeEntry(groups.flatMap((group) => group.items), pathname);
  const inSettings = settingsNav.some((group) => group.items.some((item) => item.href === pathname || item.subpages?.includes(pathname)));

  return (
    <aside className={cn("flex h-full flex-col bg-sidebar", className)}>
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b",
          collapsed ? "justify-center px-2" : "justify-between px-4"
        )}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <span className="font-serif text-[26px] leading-none tracking-[-0.01em] text-foreground">Skout AI</span>
        )}
        {!collapsed && onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="hidden h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground lg:inline-flex"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden />
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>
      <nav
        aria-label="Main"
        className="custom-scrollbar flex-1 overflow-y-auto p-2"
        onPointerOver={(e) => prefetch.start(navHref(e.target))}
        onPointerLeave={prefetch.cancel}
        onFocus={(e) => prefetch.start(navHref(e.target))}
      >
        <NavSection groups={groups} active={active} onNavigate={onNavigate} rail={collapsed} />
      </nav>
      <div className="shrink-0 space-y-0.5 border-t p-2">
        {footerNav.map((item) => (
          <SidebarLink
            key={item.href}
            item={item}
            active={item.href === "/settings/workspace" ? inSettings : pathname.startsWith(item.href)}
            rail={collapsed}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </aside>
  );
}

/** Opens the Ctrl/⌘K command palette: search records or jump to any page. */
function SearchTrigger() {
  const [shortcut, setShortcut] = useState("Ctrl K");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setShortcut("⌘K");
  }, []);
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      aria-label="Search or jump to a page"
      aria-keyshortcuts="Control+K Meta+K"
      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-card text-sm text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:w-9 max-md:justify-center md:w-64 md:px-3 xl:w-80"
    >
      <Search className="h-4 w-4 shrink-0" aria-hidden />
      <span className="hidden flex-1 truncate text-left md:inline">Search or jump to…</span>
      <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted-foreground md:inline">
        {shortcut}
      </kbd>
    </button>
  );
}

export function TopBar({ onMenuClick }: { onMenuClick?: () => void }) {
  const UserMenu = useAuthUserMenu();
  const apiFetch = useApiFetch();
  const enrichmentApi = useEnrichmentApi();
  const authReady = useAuthReady();

  const { data: workspace } = useQuery<WorkspaceData>({
    queryKey: WORKSPACE_CURRENT_QUERY_KEY,
    queryFn: () => apiFetch("/api/v1/workspaces/current"),
    enabled: authReady,
    staleTime: 30_000,
  });

  const { data: creditsData } = useQuery({
    queryKey: CREDITS_QUERY_KEY,
    queryFn: enrichmentApi.getCredits,
    enabled: authReady,
    staleTime: 0,
  });

  const { data: me } = useQuery<MeData>({
    queryKey: ["me"],
    queryFn: () => apiFetch("/api/v1/me"),
    enabled: authReady,
    staleTime: 30_000,
  });

  const workspaceName = workspace?.data?.name ?? "Workspace";
  const credits = creditsData?.balance ?? workspace?.data?.balance;
  const role = me?.role ?? "member";

  return (
    <header className="glass-chrome relative z-30 flex h-14 shrink-0 items-center gap-2 border-b px-3 sm:gap-3 sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent lg:hidden"
            aria-label="Open menu"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        )}
        <p className="min-w-0 shrink truncate text-sm text-muted-foreground">
          <span className="sm:hidden font-medium text-foreground">Skout</span>
          <span className="hidden sm:inline">
            Workspace: <span className="font-medium text-foreground">{workspaceName}</span>
          </span>
        </p>
        <SearchTrigger />
      </div>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {credits !== null && credits !== undefined && (
          <span className="hidden items-center gap-1 px-1 text-xs font-medium tabular-nums text-muted-foreground sm:flex">
            <Zap className="h-3 w-3" />
            {credits.toLocaleString()}
          </span>
        )}
        <NotificationBell />
        <ThemeToggle />
        <span className="hidden text-xs font-medium capitalize text-muted-foreground md:inline">
          {role}
        </span>
        {AUTH_ENABLED && UserMenu ? (
          <UserMenu />
        ) : null}
      </div>
    </header>
  );
}