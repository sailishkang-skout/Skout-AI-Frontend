"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  activeEntry,
  filterNavGroups,
  profileNav,
  settingsNav,
  sidebarGroups,
  type NavGroup,
  type NavItem,
} from "./nav-config";
import { useNavAccess } from "./use-nav-access";

/** Tabs for pages that belong together. Links, not buttons: each tab is a real page. */
function Tabs({ label, items, active, className }: { label: string; items: NavItem[]; active: NavItem; className?: string }) {
  const current = useRef<HTMLLIElement>(null);
  // On a phone the row scrolls: start with the open page in view. Only the row is moved: scrollIntoView would also
  // move where the keyboard starts from, so the first Tab on the page would jump past "Skip to content".
  useEffect(() => {
    const tab = current.current;
    const row = tab?.parentElement;
    if (!tab || !row) return;
    const from = tab.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollLeft += from - (row.clientWidth - tab.offsetWidth) / 2;
  }, [active.href]);
  return (
    <nav aria-label={label} className={cn("border-b", className)}>
      <ul className="custom-scrollbar -mb-px flex gap-1 overflow-x-auto">
        {items.map((tab) => {
          const isCurrent = tab.href === active.href;
          return (
            <li key={tab.href} ref={isCurrent ? current : undefined} className="shrink-0">
              <Link
                href={tab.href}
                data-tour={tab.tourId}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "block whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                  isCurrent
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border-strong hover:text-foreground"
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Settings pages: the groups as a row of pills, and the open group's pages as tabs under it. A group
 * opens on its first page; there is no group page of its own.
 */
function GroupedTabs({ title, groups, active }: { title: string; groups: NavGroup[]; active: NavItem }) {
  const open = groups.find((group) => group.items.some((item) => item.href === active.href)) ?? groups[0]!;
  return (
    <div className="mx-auto mb-5 w-full max-w-7xl">
      <nav aria-label={`${title} sections`} className="mb-2">
        <ul className="flex flex-wrap gap-1.5">
          {groups.map((group) => {
            const isOpen = group === open;
            return (
              <li key={group.label}>
                <Link
                  href={isOpen ? active.href : group.items[0]!.href}
                  aria-current={isOpen ? "true" : undefined}
                  className={cn(
                    "block whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                    isOpen
                      ? "border-transparent bg-selected text-selected-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                  )}
                >
                  {group.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <Tabs label={`${title} pages`} items={open.items} active={active} />
    </div>
  );
}

/** Wraps a page with the navigation of the section it belongs to, if any. */
export function SectionNav({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const access = useNavAccess();

  for (const [title, groups] of [
    ["Your account", profileNav],
    ["Settings", settingsNav],
  ] as const) {
    const visible = filterNavGroups(groups, access);
    const active = visible.flatMap((group) => group.items).find((item) => item.href === pathname || item.subpages?.includes(pathname));
    // The setup wizard is a full-page flow.
    if (active && pathname !== "/onboarding") {
      return (
        <>
          {visible.length > 1 ? (
            <GroupedTabs title={title} groups={visible} active={active} />
          ) : (
            <Tabs label={`${title} pages`} items={visible[0]!.items} active={active} className="mx-auto mb-5 w-full max-w-7xl" />
          )}
          {children}
        </>
      );
    }
  }

  const entries = filterNavGroups(sidebarGroups, access).flatMap((group) => group.items);
  const entry = activeEntry(entries, pathname);
  // Only on the tab pages themselves: a record's detail page has its own header and back link.
  const tab = entry?.children?.find((child) => child.href === pathname);
  return (
    <>
      {entry && tab && entry.children!.length > 1 && <Tabs label={`${entry.label} pages`} items={entry.children!} active={tab} className="mx-auto mb-5 w-full max-w-7xl" />}
      {children}
    </>
  );
}
