"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { SidebarPanel, TopBar } from "@/components/workspace/sidebar";
import { SectionNav } from "@/components/workspace/section-nav";
import { IcpEnforcement } from "@/components/layout/icp-enforcement";
import {
  ProductTourProvider,
  useProductTourOptional,
} from "@/components/onboarding/product-tour-provider";
import { Toaster } from "sonner";
import { cn } from "@/lib/utils";
import { CommandPalette } from "@/components/layout/command-palette";
import { AccessGate } from "@/components/access/access-gate";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { useIcpApi } from "@/lib/icp";
import { isOnboardingComplete } from "@/lib/scoring";

// Dexter sits on every page but is rarely the first thing used, so it loads after the page.
const WorkspaceAiChat = dynamic(() => import("@/components/ai/workspace-ai-chat").then((m) => m.WorkspaceAiChat), { ssr: false });

const SIDEBAR_COLLAPSED_KEY = "skout.sidebar.collapsed";

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const tour = useProductTourOptional();
  const pathname = usePathname();
  const authReady = useAuthReady();
  const icpApi = useIcpApi();
  const isWizard = pathname === "/onboarding" || pathname === "/onboarding/";
  // A first-time user is mid-setup: the wizard is a bare full-screen page for them. Once
  // onboarding is complete (revisiting the wizard) it renders inside the normal shell.
  const icp = useQuery({
    queryKey: ["icp"],
    queryFn: icpApi.get,
    enabled: authReady && isWizard,
    ...authQueryOptions,
  });
  const wizardOnboardingDone = isOnboardingComplete(icp.data?.config);

  // Desktop sidebar can shrink to an icon rail; remembered per browser. Read after mount so the
  // server render and first client render agree.
  const [railPreferred, setRailPreferred] = useState(false);
  useEffect(() => {
    try {
      setRailPreferred(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
    } catch {
      // Storage unavailable: start expanded.
    }
  }, []);
  const toggleRail = () =>
    setRailPreferred((prev) => {
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, prev ? "0" : "1");
      } catch {
        // Not remembered; still toggles for this visit.
      }
      return !prev;
    });
  // The product tour points at labelled sidebar links, so it always gets the full sidebar.
  const rail = railPreferred && tour?.phase !== "tour";

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  // Keep mobile nav open during the tour so sidebar targets are visible.
  useEffect(() => {
    if (tour?.phase !== "tour") return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(min-width: 1024px)").matches) return;
    setMobileOpen(true);
  }, [tour?.phase, tour?.stepIndex]);

  if (isWizard && !wizardOnboardingDone) {
    return <main className="min-h-svh overflow-y-auto bg-background">{children}</main>;
  }

  return (
    <div className="flex h-svh min-h-0 w-full overflow-hidden">
      {/* First in the tab order, seen only when focused: past the sidebar and top bar to the page (WCAG 2.4.1). */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:border focus:border-border focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-lg"
      >
        Skip to content
      </a>
      <div
        className={cn(
          "hidden shrink-0 border-r transition-[width] duration-200 lg:block",
          rail ? "w-16" : "w-64"
        )}
      >
        <SidebarPanel className="h-full w-full" collapsed={rail} onToggleCollapsed={toggleRail} />
      </div>

      {mobileOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/40 lg:hidden"
            aria-label="Close menu overlay"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 z-50 w-[min(100%,18rem)] border-r border-border bg-sidebar shadow-xl lg:hidden">
            <SidebarPanel
              className="h-full"
              onNavigate={() => {
                if (tour?.phase === "tour") return;
                setMobileOpen(false);
              }}
              onClose={() => setMobileOpen(false)}
            />
          </div>
        </>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar onMenuClick={() => setMobileOpen(true)} />
        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            "focus:outline-none flex-1 overflow-y-auto overflow-x-hidden p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6"
          )}
        >
          <SectionNav>{children}</SectionNav>
        </main>
      </div>
      <WorkspaceAiChat />
      <CommandPalette />
      <Toaster theme="system" position="top-right" richColors closeButton />
    </div>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  // When this visit to the app began; see IcpEnforcement.verifiedSince.
  const [startedAt] = useState(() => Date.now());
  return (
    <ProductTourProvider>
      <AccessGate>
        <IcpEnforcement verifiedSince={startedAt}>
          <DashboardShellInner>{children}</DashboardShellInner>
        </IcpEnforcement>
      </AccessGate>
    </ProductTourProvider>
  );
}
