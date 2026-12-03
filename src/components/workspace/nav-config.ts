import {
  BadgeCheck,
  Bell,
  ClipboardCheck,
  BarChart3,
  ArrowRightLeft,
  BookOpen,
  Building,
  Briefcase,
  Building2,
  CalendarClock,
  CheckSquare,
  Flame,
  GitMerge,
  Inbox,
  LayoutDashboard,
  Linkedin,
  List,
  Mail,
  Megaphone,
  Phone,
  Radar,
  ScanSearch,
  Search,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  Upload,
  UserPlus,
  UserRound,
  Users2,
  Zap,
} from "lucide-react";
import { featureForAppPath, isFeatureOn, type FeatureMap } from "@/lib/feature-nav";
import { hasNavPermission } from "@/lib/nav-permissions";

export type NavItem = {
  href: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  /** Product tour spotlight target id (data-tour) */
  tourId?: string;
  /** Only match this exact pathname — use when `href` is also a prefix of sibling routes. */
  exact?: boolean;
  /** Permission key(s) returned by the authenticated /me endpoint — any one key in a list is enough. */
  requiredPermission?: string | readonly string[];
  /** The page itself refuses anyone who is not an owner or admin, so don't offer it to them. */
  adminOnly?: boolean;
  /** Pages reached from this one, which keep its tab open. */
  subpages?: string[];
  /** Pages sharing this sidebar entry. Shown as tabs on each of them, never in the sidebar. */
  children?: NavItem[];
};

export type NavGroup = { label: string; items: NavItem[] };

export interface NavAccess {
  granted: readonly string[];
  features?: Partial<FeatureMap>;
  /** Unknown while loading: admin pages stay visible and the page (and API) still decide. */
  role?: string;
}

// The sidebar follows the user's journey. Every page keeps its own URL; pages that belong together
// share one entry and appear as tabs.

export const homeNav: NavGroup[] = [
  {
    label: "Home",
    items: [
      { href: "/dashboard", label: "Command Center", icon: LayoutDashboard, tourId: "nav-dashboard" },
      { href: "/today", label: "Today", icon: Bell },
    ],
  },
];

export const prospectsNav: NavGroup[] = [
  {
    label: "Prospects",
    items: [
      { href: "/prospects/search", label: "Search & Discover", icon: Search, tourId: "nav-prospect-search" },
      {
        href: "/lists",
        label: "Lists & Smart Lists",
        icon: List,
        tourId: "nav-lists",
        children: [
          { href: "/lists", label: "Lists" },
          { href: "/smart-lists", label: "Smart lists", tourId: "nav-smart-lists" },
        ],
      },
      { href: "/tam", label: "Market (TAM)", icon: Radar, tourId: "nav-tam" },
      {
        href: "/enrichment",
        label: "Enrichment",
        icon: Zap,
        tourId: "nav-enrichment",
        children: [
          { href: "/enrichment", label: "Overview", exact: true, requiredPermission: "enrichment:read" },
          { href: "/enrichment/workbooks", label: "Waterfall", tourId: "nav-workbooks", requiredPermission: "enrichment:read" },
          // Only when the workspace has WORKBOOKS_V2 on (an opt-in feature: filterNavItem drops it otherwise).
          { href: "/enrichment/workbooks-v2", label: "Workbooks", requiredPermission: "enrichment:read" },
          { href: "/enrichment/providers", label: "Providers", requiredPermission: "enrichment:admin" },
          { href: "/intelligence/email", label: "Email tools", exact: true, tourId: "nav-email-intelligence" },
        ],
      },
    ],
  },
];

export const crmNav: NavGroup[] = [
  {
    label: "CRM",
    items: [
      { href: "/crm", label: "Overview", icon: BarChart3, exact: true },
      { href: "/crm/deals", label: "Deals", icon: Briefcase },
      {
        href: "/crm/companies",
        label: "Accounts",
        icon: Building2,
        children: [
          { href: "/crm/companies", label: "Accounts" },
          { href: "/crm/360", label: "Account 360", tourId: "nav-account-360" },
          { href: "/crm/identity-merge", label: "Duplicates", tourId: "nav-identity-merge" },
        ],
      },
      { href: "/crm/contacts", label: "Contacts", icon: Users2 },
    ],
  },
];

/** People and companies captured from LinkedIn. Its own section, each page an entry. */
export const linkedinNav: NavGroup[] = [
  {
    label: "LinkedIn Enrichment",
    items: [
      { href: "/enrichment/linkedin", label: "Overview", icon: Linkedin, exact: true, tourId: "nav-linkedin-enrichment", requiredPermission: "enrichment:read" },
      { href: "/enrichment/people", label: "People", icon: UserRound, requiredPermission: "enrichment:read" },
      { href: "/enrichment/companies", label: "Companies", icon: Building, requiredPermission: "enrichment:read" },
      { href: "/enrichment/job-changes", label: "Job changes", icon: ArrowRightLeft, requiredPermission: "enrichment:read" },
      {
        href: "/enrichment/capture",
        label: "Capture",
        icon: ScanSearch,
        children: [
          { href: "/enrichment/capture", label: "Capture", exact: true, requiredPermission: "enrichment:capture" },
          { href: "/enrichment/capture-queue", label: "Capture queue", requiredPermission: "enrichment:read" },
          { href: "/enrichment/add", label: "Add LinkedIn link", requiredPermission: "enrichment:enrich" },
        ],
      },
      { href: "/enrichment/campaigns", label: "Campaigns", icon: Megaphone, requiredPermission: "enrichment:read" },
    ],
  },
];

export const engageNav: NavGroup[] = [
  {
    label: "Engage",
    items: [
      { href: "/sequences", label: "Sequences", icon: Mail, tourId: "nav-sequences" },
      {
        href: "/inbox",
        label: "Inbox",
        icon: Inbox,
        tourId: "nav-inbox",
        children: [
          { href: "/inbox", label: "Conversations", exact: true },
          { href: "/inbox/manual-review", label: "Needs review" },
          { href: "/ai/review", label: "AI drafts", tourId: "nav-ai-review" },
        ],
      },
      {
        href: "/settings/calling",
        label: "Calling & voice",
        icon: Phone,
        tourId: "nav-calling",
        children: [
          { href: "/settings/calling", label: "Calling" },
          { href: "/settings/numbers", label: "Phone numbers", tourId: "nav-phone-numbers" },
          { href: "/linkedin/voice", label: "LinkedIn voice", tourId: "nav-linkedin-voice" },
        ],
      },
      {
        href: "/deliverability",
        label: "Deliverability",
        icon: Target,
        tourId: "nav-deliverability",
        children: [
          { href: "/deliverability", label: "Accounts & domains" },
          { href: "/warmup", label: "Warm-up", exact: true, tourId: "nav-email-warmup" },
          { href: "/warmup/mailboxes", label: "Mailboxes" },
          { href: "/warmup/control", label: "Control" },
          { href: "/warmup/health", label: "Health" },
          { href: "/warmup/conversations", label: "Warm-up threads" },
          { href: "/warmup/domains", label: "Warm-up domains" },
          { href: "/warmup/pools", label: "Pools" },
          { href: "/warmup/network", label: "Partner network" },
          { href: "/warmup/operations", label: "Kill switches" },
        ],
      },
      { href: "/crm/tasks", label: "Tasks", icon: CheckSquare },
      {
        href: "/crm/meetings",
        label: "Meetings",
        icon: CalendarClock,
        children: [
          { href: "/crm/meetings", label: "List" },
          { href: "/crm/calendar", label: "Calendar" },
        ],
      },
    ],
  },
];

export const dexterNav: NavGroup[] = [
  {
    label: "Dexter AI",
    items: [
      { href: "/dexter", label: "Dexter", icon: Sparkles, tourId: "nav-dexter-orchestrator" },
      { href: "/approvals", label: "Approvals", icon: ClipboardCheck },
      {
        href: "/workflows",
        label: "Workflows",
        icon: GitMerge,
        tourId: "nav-workflow-studio",
        children: [
          { href: "/workflows", label: "Studio" },
          { href: "/settings/automation-rules", label: "Rules", tourId: "nav-automation-rules" },
          { href: "/settings/automation-policy", label: "Autonomy", tourId: "nav-automation-policy" },
          { href: "/settings/draft-auto-approve", label: "Auto-approve", tourId: "nav-draft-auto-approve" },
          { href: "/settings/ai-operations", label: "AI operations", adminOnly: true },
        ],
      },
      { href: "/decisions", label: "Decisions", icon: BadgeCheck, tourId: "nav-decisions" },
    ],
  },
];

export const intelligenceNav: NavGroup[] = [
  {
    label: "Insights",
    items: [
      { href: "/signals", label: "Signals", icon: Flame, tourId: "nav-signal-center" },
      {
        href: "/admin/revenue",
        label: "Revenue",
        icon: TrendingUp,
        tourId: "nav-revenue-intelligence",
        children: [
          { href: "/admin/revenue", label: "Overview", adminOnly: true },
          { href: "/crm/intelligence", label: "Deal health", tourId: "nav-deal-intelligence" },
          { href: "/admin/reporting", label: "Forecast", tourId: "nav-reporting" },
          { href: "/admin/cro", label: "CRO Copilot", tourId: "nav-cro-copilot", adminOnly: true },
          { href: "/admin/gtm-learning", label: "GTM learning", tourId: "nav-gtm-learning", adminOnly: true },
        ],
      },
      { href: "/analytics", label: "Usage", icon: BarChart3, tourId: "nav-analytics" },
    ],
  },
];

/** Pinned under the groups, outside any heading. */
export const footerNav: NavItem[] = [
  { href: "/guides", label: "Help & guides", icon: BookOpen, tourId: "nav-guides" },
  { href: "/settings/workspace", label: "Settings", icon: Settings, tourId: "nav-workspace" },
];

/** Workspace settings: one sidebar entry, its pages as grouped tabs above the content. */
export const settingsNav: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/settings/workspace", label: "General & billing" },
      { href: "/settings/team", label: "Team", tourId: "nav-team" },
      { href: "/settings/icp", label: "Ideal customer profile", tourId: "nav-icp-settings" },
      { href: "/onboarding", label: "Setup wizard", tourId: "nav-icp-wizard" },
    ],
  },
  {
    label: "Connections",
    items: [
      {
        href: "/settings/integrations",
        label: "Integrations",
        tourId: "nav-integrations",
        // Where Google sends people back after signing in.
        subpages: ["/settings/calendar", "/settings/google-sheets"],
      },
      { href: "/settings/data-providers", label: "Data providers", tourId: "nav-data-providers" },
      { href: "/settings/developers", label: "Developers", tourId: "nav-developers" },
    ],
  },
  {
    label: "Data & alerts",
    items: [
      { href: "/settings/alert-rules", label: "Signal alerts", tourId: "nav-alert-rules" },
      { href: "/settings/regional-brief", label: "Regional brief", tourId: "nav-regional-brief" },
      { href: "/settings/corpus", label: "Data pipeline", tourId: "nav-corpus" },
    ],
  },
  {
    label: "Security & admin",
    items: [
      { href: "/settings/compliance", label: "Compliance", tourId: "nav-compliance" },
      { href: "/settings/sso", label: "SSO & SCIM", tourId: "nav-sso" },
      { href: "/admin/control-plane", label: "Control plane", tourId: "nav-control-plane", adminOnly: true },
      { href: "/admin/incidents", label: "Incidents", tourId: "nav-incidents" },
    ],
  },
];

/** The signed-in person's own pages, reached from the avatar menu. */
export const profileNav: NavGroup[] = [
  {
    label: "Your account",
    items: [
      { href: "/profile", label: "Profile", icon: UserRound },
      { href: "/settings/account", label: "Password & sessions", tourId: "nav-account-security" },
      { href: "/settings/notifications", label: "Notifications", tourId: "nav-notifications" },
    ],
  },
];

/** Ways to add people, offered on Search and Lists. Not sidebar entries, but still searchable pages. */
export const addProspectNav: NavItem[] = [
  { href: "/prospects/add", label: "Add a prospect", icon: UserPlus, tourId: "nav-add-prospect" },
  { href: "/import", label: "Import a file", icon: Upload, tourId: "nav-import" },
];

/** What the sidebar lists. */
export const sidebarGroups: NavGroup[] = [
  ...homeNav,
  ...prospectsNav,
  ...engageNav,
  ...linkedinNav,
  ...crmNav,
  ...dexterNav,
  ...intelligenceNav,
];

/** Every page there is, for search. */
export const allNavGroups: NavGroup[] = [
  ...sidebarGroups,
  { label: "Add prospects", items: addProspectNav },
  ...profileNav,
  ...settingsNav.map((group) => ({ ...group, label: `Settings · ${group.label}` })),
  { label: "Help", items: footerNav.slice(0, 1) },
];

/** Drops pages the user cannot open; an entry whose pages are all gone is dropped too. */
export function filterNavItem(item: NavItem, access: NavAccess): NavItem | null {
  if (!hasNavPermission(item.requiredPermission, access.granted)) return null;
  if (item.adminOnly && access.role !== undefined && access.role !== "owner" && access.role !== "admin") return null;
  if (!item.children) {
    const feature = featureForAppPath(item.href);
    return feature && !isFeatureOn(access.features, feature) ? null : item;
  }
  const children = item.children.map((child) => filterNavItem(child, access)).filter((child): child is NavItem => child !== null);
  return children.length ? { ...item, children } : null;
}

export function filterNavGroups(groups: NavGroup[], access: NavAccess): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.map((item) => filterNavItem(item, access)).filter((item): item is NavItem => item !== null),
    }))
    .filter((group) => group.items.length > 0);
}

function matches(item: NavItem, pathname: string): boolean {
  return pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`));
}

/** Whether the path is this entry's page, one of its tabs, or a page beneath them. */
export function containsPath(item: NavItem, pathname: string): boolean {
  if (item.children?.length) return item.children.some((child) => containsPath(child, pathname));
  return matches(item, pathname);
}

/** Where clicking the entry goes: its first tab the user can open. */
export function entryHref(item: NavItem): string {
  return item.children?.length ? item.children[0]!.href : item.href;
}

/** Of the entries containing the path, the one with the longest match, so "/enrichment/people" beats "/enrichment". */
export function activeEntry(items: NavItem[], pathname: string): NavItem | undefined {
  const score = (item: NavItem): number =>
    item.children?.length
      ? Math.max(-1, ...item.children.map(score))
      : matches(item, pathname)
        ? item.href.length
        : -1;
  let best: NavItem | undefined;
  let bestScore = -1;
  for (const item of items) {
    const s = score(item);
    if (s > bestScore) {
      best = item;
      bestScore = s;
    }
  }
  return best;
}
