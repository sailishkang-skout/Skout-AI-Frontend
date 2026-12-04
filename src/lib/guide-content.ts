import type { GuideSlug } from "@/lib/guides";
import { ACTIONS, FORMULAS, OFFERED_ENRICHMENTS } from "@/lib/workbooks-v2-columns";
import { STATE_LABEL } from "@/lib/workbooks-v2-cells";
import { DATA_TYPES, DEDUPE_OPTIONS } from "@/lib/workbooks-v2-import";
import { MAX_SELECTED_ROWS, SCOPES } from "@/lib/workbooks-v2-runs";
import { MAX_EXPORT_SELECTION } from "@/lib/workbooks-v2-export";
import { FULL_GRID_WIDTH } from "@/lib/screen-width";
import { WALKTHROUGH_VIDEO } from "@/lib/workbooks-v2-walkthrough";

/** A short screen recording of the main flow, with captions and a transcript. Only set once the files are published. */
export type GuideVideo = { src: string; captions: string; poster?: string; transcript: string[] };

export type GuideSectionContent = {
  title: string;
  description?: string;
  steps?: string[];
  body?: string[];
  note?: string;
};

const list = (items: ReadonlyArray<{ label: string }>) => items.map((i) => i.label).join(", ");
const n = (v: number) => v.toLocaleString("en-US");

/**
 * Workbooks V2 help (WB2-115). Every button, menu and state name here comes from the app's own lists, so it changes
 * with the product; guide-content.workbooks-v2.test.ts fails if a name used in the text no longer exists.
 */
const WORKBOOKS_V2 = {
  video: WALKTHROUGH_VIDEO,
  sections: [
    {
      title: "How it works",
      body: [
        "A workbook is a live spreadsheet. Your rows live in the workbook, and every kind of lookup is a column you add from a menu. Cells fill in as a column runs.",
        "The whole flow is four steps: Add rows, Add column, Run, then check the results and Export. The first time you open a workbook, a short guide points at each button: choose Next to move through it, or Skip guide.",
        `On screens narrower than ${FULL_GRID_WIDTH}px, workbooks are view-only: you can look, search, filter, sort and export, but not edit or run.`,
      ],
      note: "Workbooks V2 is in beta and is switched on for your workspace by Skout. If you do not see a Workbooks tab under Enrichment, it is not on for your workspace yet. Once it is switched on, your earlier workbooks (the Waterfall tab) become read-only: see Your old workbooks below.",
    },
    {
      title: "1. Create a workbook and add rows",
      steps: [
        "Open Enrichment in the sidebar, then the Workbooks tab. Choose New workbook, give it a name and choose Create workbook.",
        "Choose Add rows → CSV file. The file can have up to 100,000 rows and 50 MB, in UTF-8, with the column names on the first line.",
        "For each column in your file, choose which workbook column it goes into, create a new column for it (name and type), or choose Don’t import.",
        `Under Skip duplicates by, choose one: ${list(DEDUPE_OPTIONS)}. You have to choose before you can import.`,
        "Choose Import (the button shows how many rows). You can follow its progress, and download the skipped rows to see why they were not added.",
      ],
      body: [
        "Other ways to add rows are in the same Add rows menu: Lists and smart lists, People from Prospect Search, Paste or type, HubSpot or Pipedrive records, Apollo saved contacts, Google Sheets and an Inbound webhook. HubSpot, Pipedrive, Apollo and Google Sheets need a connection first: Pipedrive and Apollo take an API key in Settings → Integrations. Salesforce shows “(not available yet)”.",
      ],
      note: "Adding rows runs nothing and costs nothing. Adding rows later, or editing a cell, never starts a column on its own: you always choose when to run.",
    },
    {
      title: "2. Add columns",
      description: "Choose Add column. Columns come in five groups.",
      body: [
        `Input: ${list(DATA_TYPES)}. Your imported data is in input columns, and typed values are checked (an invalid email is flagged).`,
        `Enrichment: ${list(OFFERED_ENRICHMENTS)}. These look up data for each row.`,
        "AI: AI column. Write a prompt and insert other columns from the column picker instead of typing keys by hand.",
        `Formula: ${list(FORMULAS)}. These work out a value from other columns and cost nothing.`,
        `Actions: ${list(ACTIONS)}. These send each row somewhere and use no Data Credits.`,
      ],
      steps: [
        "Choose Add column, then the kind of column. For example, Enrichment → Find work email.",
        "Choose which of your columns it reads. Skout suggests a match from the column names; change it if it is wrong. Find work email needs a LinkedIn URL, or a name and a company domain.",
        "Optional: open Run and choose the settings button beside the column, to reach Column settings. There you can put your own provider keys before or after Skout data, choose whether a found email must verify as valid (it must, unless you change it) or may be a catch-all address, set Max credits per row, and add an Only run if condition. Saving runs nothing.",
      ],
      note: "A row that is missing a value the column reads shows “Needs input” and is not run. Fill in the value, or map another column in column settings.",
    },
    {
      title: "3. Run a column",
      description: "Running is a choice you make, and you see the cost before anything starts.",
      steps: [
        "Choose Run, then the column and which rows: " + SCOPES.map((s) => s.label).join(", ") + `. (Tick rows first to use Selected rows; up to ${n(MAX_SELECTED_ROWS)} at once.)`,
        "Read the preview: how many rows will run, how many are skipped and why, and the Most Data Credits this could cost. Compare it with your Data Credit balance.",
        "Tick the confirmation if the preview asks for one, then choose Start run.",
        "Follow progress in Runs. A run carries on in the background, so you can leave the page. You can pause, resume or cancel it there; finished results are kept.",
      ],
      body: [
        "There are no automatic or scheduled runs: new rows, edited cells and rows arriving from a webhook wait until you run them.",
        "While Workbooks V2 is in beta, columns that use Data Credits cannot be run everywhere yet. If you see “Running columns is not available yet”, nothing was started or charged.",
      ],
      note: "Running columns is for workspace owners and admins. If your balance does not cover the most a run could cost, you can choose Run as many rows as the balance covers: rows run in order until the balance runs out, then the run pauses and you can resume it after buying credits.",
    },
    {
      title: "4. Check the results",
      description: "Every cell shows one of these states.",
      body: [
        `${STATE_LABEL.queued}: waiting for its turn. ${STATE_LABEL.running}: being looked up now.`,
        `${STATE_LABEL.found}: a value was found and passed the column’s rule (for Find work email, the address must verify as valid unless you changed that). For Verify email, any definite answer, including invalid, counts as found.`,
        `${STATE_LABEL.not_found}: nothing was found, or nothing passed the column’s quality rule.`,
        `${STATE_LABEL.skipped}: the row was not run. The preview and the cell say why: an “Only run if” condition, missing inputs, a suppressed or opted-out person, or the maximum credits per row.`,
        `${STATE_LABEL.error}: the lookup failed. Try the row again later.`,
        `${STATE_LABEL.needs_input}: a value the column reads is missing.`,
        "Click a cell to open its details: the value, the confidence, the Data Credits charged, when it was found, and the reason for a miss or error. Owners and admins can choose Retry this row (or Run this row again) to try just that row; you see the cost first, and an existing value is replaced, and charged, only if a different one is found.",
      ],
    },
    {
      title: "5. Data Credits and provider names",
      body: [
        "Data Credits are charged only when a value is found. Misses, errors, skipped rows and values reused from your Skout data are free, as are formula and action columns. AI columns use your plan’s AI actions, not Data Credits.",
        "Skout data means the sources Skout manages. Cells show the value, the confidence and the credits, and never name those sources. A provider you connected with your own key (Settings → Data providers) is shown by name. Values found with your own key still use Data Credits, at your own-key price, and your provider may charge you too.",
        "Prices can differ between workspaces: before starting, check the most the run could cost in its preview.",
      ],
    },
    {
      title: "6. Export",
      steps: [
        "Choose Export. This needs permission to edit workbooks.",
        "Under Which rows, choose All rows, Filtered rows (when a filter or search is on) or Selected rows.",
        "Choose the columns and their order, then choose Export.",
      ],
      body: [
        `You can export up to ${n(MAX_EXPORT_SELECTION)} ticked rows at once. More than ${n(10_000)} rows are prepared in the background and emailed to you as a link; sign in to download the file within 7 days. If a large export cannot be prepared, export ${n(10_000)} rows or fewer, or try later.`,
        "Values that a spreadsheet would run as a formula are written as text, with an apostrophe (') in front.",
      ],
    },
    {
      title: "When something goes wrong",
      description: "What it means, and what to do.",
      body: [
        "“Needs input”: a value the column reads is missing. Fill it in, or map another column in column settings.",
        "“Not found”: no source had a result. Check the values the row reads; turn on another source in column settings or connect your own key in Settings → Data providers.",
        "“Skipped: missing inputs”, “Skipped: condition not met”, “Skipped: suppressed or opted out”: nothing was charged. Change the condition or fill the value if the row should run; a suppressed person is skipped on purpose.",
        "“Something changed since this preview, so nothing was started”: preview the run again and confirm what it shows.",
        "Not enough credits: buy credits in Settings → Workspace, run fewer rows, or choose Run as many rows as the balance covers.",
        "“Running columns is not available yet”: nothing was started or charged. Try again later, or contact Skout support.",
        `Buttons for editing or running are missing or greyed out: use a window at least ${FULL_GRID_WIDTH}px wide, or ask a workspace owner or admin about your access.`,
        "A run is paused: open Runs to see why, and Resume it once it is fixed.",
        "Import problems: correct the file (UTF-8, names on the first line, no more than 100,000 rows and 50 MB) and upload it again.",
      ],
      note: "Still stuck? Contact Skout support and say which workbook and which step.",
    },
    {
      title: "Your old workbooks",
      body: [
        "From the moment Workbooks V2 is switched on, your earlier workbooks are read-only: nothing in them can be run, activated or edited. You find them under Enrichment → Workbooks, on the Archived workbooks tab.",
        "You can Open one to look at it. With permission to edit workbooks you can also choose Export results, or Convert to new workbook, which copies rows, columns and past results into a new workbook free of charge and leaves the old one unchanged.",
        "People whose data has been erased are left out of a conversion, and What changed in the conversion lists anything that could not be carried over as it was. When you open an old workbook, names, email and phone show each person’s current details; export its results for what each run found.",
      ],
    },
  ],
} satisfies { video?: GuideVideo; sections: GuideSectionContent[] };

export const GUIDE_CONTENT: Record<GuideSlug, { video?: GuideVideo; sections: GuideSectionContent[] }> = {
  workspace: {
    sections: [
      {
        title: "Rename your workspace",
        steps: [
          "Open Settings → Workspace.",
          "Edit the Name field.",
          "Click Save. The new name appears in the top bar and dashboard.",
        ],
      },
      {
        title: "Credits & billing",
        steps: [
          "Check your current credit balance on the same page.",
          "Choose a credit pack and complete Razorpay checkout.",
          "Review usage history in the transactions table.",
        ],
        note: "Credits power search, enrichment, verification, and some exports. Top-ups usually appear within a few seconds after payment confirmation.",
      },
    ],
  },
  "connect-inbox": {
    sections: [
      {
        title: "Before you start",
        body: [
          "Sequence and Inbox replies send through your connected mailbox (SMTP), not SES.",
          "For Gmail, create an App Password (Google Account → Security → 2-Step Verification → App passwords).",
          "IMAP is required if you want inbound replies to appear in Skout Inbox.",
        ],
      },
      {
        title: "Connect the inbox",
        steps: [
          "Open Deliverability → Inboxes → Connect inbox.",
          "Choose provider (Gmail / Microsoft / SMTP) and enter the email address.",
          "SMTP: host/port (e.g. smtp.gmail.com:465), username = email, password = app password.",
          "IMAP: host/port (e.g. imap.gmail.com:993) for inbound sync.",
          "Click Verify connection (test-send). Status must become Active before sequences use it.",
        ],
        note: "Pending / unverified inboxes are skipped by sequence sending. Pause an inbox anytime from the inbox card.",
      },
      {
        title: "Test end-to-end",
        steps: [
          "Activate a short sequence and enroll a prospect you control, or send from Inbox.",
          "Confirm the message in Gmail/Outlook Sent.",
          "Reply from that mailbox and wait up to ~5 minutes for IMAP poll to show it in Skout Inbox.",
        ],
      },
    ],
  },
  "sending-domain": {
    sections: [
      {
        title: "Add the domain",
        steps: [
          "Open Deliverability → Domains.",
          "Enter the domain you send from (e.g. outreach.yourcompany.com) and click Add domain.",
          "Expand DNS records on the domain card and copy each Name / Value.",
        ],
        note: "Do not add gmail.com or other consumer domains — you must control DNS for the domain.",
      },
      {
        title: "Publish DNS records",
        body: [
          "SPF (TXT on the domain): must include _spf.skout.dev.",
          "DKIM (TXT at skout._domainkey.<domain>): value must start with v=DKIM1.",
          "DMARC (TXT at _dmarc.<domain>): value must start with v=DMARC1.",
          "MX: at least one MX record must exist for the domain.",
        ],
      },
      {
        title: "Verify",
        steps: [
          "Wait for DNS propagation (often minutes; sometimes longer).",
          "Use Verify on the domain card (or POST /api/v1/domains/:id/verify).",
          "Refresh Domains — SPF / DKIM / DMARC / MX should show Pass.",
          "Domain is fully verified only when all four checks pass.",
        ],
        note: "If DKIM shows a placeholder key, contact support for the production public key. MX “pass” only means an MX exists, not that mail must route through Skout.",
      },
    ],
  },
  deliverability: {
    sections: [
      {
        title: "Inboxes tab",
        body: [
          "Shows connected mailboxes, daily send usage, bounce/spam rates, and warmup status.",
          "Open inbox details for SMTP/IMAP hosts and a shortcut into Inbox filtered to that mailbox.",
        ],
      },
      {
        title: "LinkedIn / WhatsApp",
        body: [
          "After you save a Unipile key under Settings → Integrations, connect accounts here.",
          "Those accounts power Inbox LinkedIn/WhatsApp tabs and sequence LinkedIn steps.",
        ],
      },
      {
        title: "Domains tab",
        body: [
          "Manage sending domains and DNS health (SPF, DKIM, DMARC, MX).",
          "Follow the Sending domain guide to publish records and verify.",
        ],
      },
      {
        title: "Analytics tab",
        body: [
          "30-day send volume vs daily capacity.",
          "Bounce and spam rates derived from recent outbound volume and classified bounces.",
          "Keep bounce rate under ~2% for healthy deliverability.",
        ],
      },
    ],
  },
  integrations: {
    sections: [
      {
        title: "Enrichment BYOK keys",
        steps: [
          "Open Settings → Integrations.",
          "Paste a provider API key (Hunter, Apollo, etc.) and Save.",
          "Optionally Test the key before saving.",
          "Enrichment prefers your key first (with a Skout credit discount when applicable).",
        ],
        note: "Remove a key anytime to fall back to platform keys when available.",
      },
      {
        title: "Unipile (LinkedIn & WhatsApp)",
        steps: [
          "Paste your Unipile DSN / API key on the same Integrations page.",
          "Open Deliverability → LinkedIn / WhatsApp and complete hosted auth for each account.",
          "Use Inbox to message, and add LinkedIn steps in Custom sequences.",
        ],
      },
      {
        title: "Email intelligence",
        body: [
          "When email-intel is configured, list Verify and send eligibility use it before SMTP catch-all checks.",
          "Risky / catch-all addresses can be blocked on sequence send; inconclusive SMTP timeouts fail open.",
        ],
      },
    ],
  },
  "sequences-ai": {
    sections: [
      {
        title: "Three ways to start",
        body: [
          "Manually from scratch — Custom (C) visual builder: email, LinkedIn, call, WhatsApp, wait, condition, goal.",
          "Use existing templates — Mode A (email-first SaaS VP) or Mode B (LinkedIn-first connect). Same engine underneath.",
          "Do it with Dexter AI — describe the goal; Dexter drafts a Mode C cadence you can edit.",
        ],
        note: "A and B are opinionated defaults. C is Custom. Platform safety (suppression, eligibility, business hours) cannot be bypassed.",
      },
      {
        title: "Visual builder & Yes/No branches",
        steps: [
          "Open the sequence → Builder. Drag or add Email / LinkedIn / Call / Condition / Delay / Goal.",
          "On a condition node, pick a signal (e.g. LinkedIn invite accepted) and a max wait.",
          "Accepted → Yes branch (e.g. LinkedIn message). Declined or still pending after the wait → No / email fallback.",
          "Optional: enable Compound AND / OR / NOT and stack clauses (ICP ≥, has email, opened, etc.).",
        ],
      },
      {
        title: "A/B/C step copy",
        body: [
          "Sendable steps can hold variants A+B by default. Variant C is extra testing in Custom.",
          "Weights control traffic. Assignment is sticky per prospect.",
        ],
      },
      {
        title: "50/50 A/B experiment",
        steps: [
          "Sequences → A/B experiment (50/50), or New sequence → that card.",
          "Skout creates Mode A + Mode B from templates under one experiment.",
          "Click Start test (both sequences must be active — Skout activates them for you).",
          "Enroll a list. Assignment is deterministic: sha256(experimentId:prospectId) — same person always lands on the same arm.",
          "Compare reply / completion rates on the experiment page.",
        ],
      },
      {
        title: "Publish versions & Activity",
        body: [
          "Activate publishes a snapshot. In-flight enrollments stay on that version even if you edit later.",
          "Click Publish version after live edits so new enrollments pick up the change.",
          "Activity tab is the explainable ledger: enrolled, conditions, branches, fallbacks, stops.",
        ],
      },
      {
        title: "Ask vs Auto (AI segregation)",
        body: [
          "Ask mode: AI proposes copy or a cadence. Nothing is saved until you click Apply / Create sequence.",
          "Auto mode: AI applies email copy to the focused step, or creates the sequence immediately.",
          "AI drafts can go to AI Review before send — see the AI Review and Draft auto-approve guides.",
        ],
        note: "Connect an active inbox before expecting emails to send. LinkedIn steps need a connected Unipile account.",
      },
    ],
  },
  "ai-review": {
    sections: [
      {
        title: "Why AI Review exists",
        body: [
          "AI Review is the human-in-the-loop queue for outreach written by AI.",
          "Drafts stay pending until someone on your team approves, edits, or rejects them.",
        ],
      },
      {
        title: "Review a draft",
        steps: [
          "Open Outreach → AI review.",
          "Filter by Pending / Edited / Approved / Rejected.",
          "Open a draft, edit subject/body if needed, then Approve (sends when eligible) or Reject.",
          "Use bulk approve for multiple drafts you have already spot-checked.",
        ],
        note: "Ask-mode chat with “stage for review” can send emails here automatically when a prospect is in context. Auto-approved drafts still appear here, tagged.",
      },
    ],
  },
  "import-prospects": {
    sections: [
      {
        title: "Supported files",
        body: [
          "CSV and Excel (.xlsx / .xls) with columns like Name, Email, Company, Domain, Title.",
          "PDF contact lists — text extracted, or OCR via OpenRouter when needed.",
          "Images (PNG/JPEG) of lists or business cards — OCR extracts rows.",
        ],
      },
      {
        title: "Import flow",
        steps: [
          "Open Discover → Import (or Import from Lists).",
          "Upload a file (max 8MB).",
          "Preview parsed rows; fix or remove bad rows if needed.",
          "Choose an existing list or type a new list name.",
          "Click Import. Optionally enable auto-enrich for the first batch.",
        ],
        note: "Each row needs a full name and a company domain (or an email so domain can be derived).",
      },
    ],
  },
  "billing-invoices": {
    sections: [
      {
        title: "Buy credits",
        steps: [
          "Open Settings → Workspace → Credits.",
          "Pick a pack and complete Razorpay checkout.",
          "Credits appear after payment verification (or webhook).",
        ],
      },
      {
        title: "Download monthly invoices",
        steps: [
          "Scroll to Invoices on the Workspace page.",
          "Invoices are grouped by calendar month from paid Razorpay orders.",
          "Click Download to save an HTML invoice (open it and Print → Save as PDF if needed).",
        ],
      },
    ],
  },
  "lists-enrich": {
    sections: [
      {
        title: "Build a list",
        steps: [
          "Create a list from Lists, or import prospects onto a new list.",
          "Add members from Prospect search, Add prospect, or smart-list activation.",
          "Run Enrich / Score / Verify from the list detail page.",
          "Turn on Signal overlay to show funding, hiring, tech, and risk badges on each row. Click a badge for source, date, and confidence.",
        ],
        note: "Verify uses email intelligence when configured, then SMTP. Catch-all / risky addresses may be blocked on send.",
      },
      {
        title: "Enroll into a sequence",
        steps: [
          "Activate the sequence first (draft → active publishes version 1).",
          "From Lists: select lists → Run sequence, or open the sequence → Enroll tab and pick a list.",
          "For a 50/50 test, open the experiment → Enroll list 50/50 instead.",
          "Confirm progress on sequence Analytics and Activity.",
        ],
        note: "Connect an active inbox before expecting emails to send. LinkedIn invite steps need Unipile.",
      },
    ],
  },
  "search-icp": {
    sections: [
      {
        title: "Set your ICP",
        steps: [
          "Open ICP → Setup wizard (/onboarding) or Settings → ICP.",
          "Capture industries, geo, seniority, company size, buyer titles, and product pains.",
          "Save. Scoring and search use this profile immediately.",
        ],
        note: "A GDPR-compliant badge is shown during onboarding. Revisit ICP anytime your GTM motion changes.",
      },
      {
        title: "Search the corpus",
        steps: [
          "Open Discover → Prospect search.",
          "Filter by role, company, location, tech, and other signals.",
          "Score results against ICP, then activate selected people into a list.",
        ],
        note: "Search costs credits per page. The AI chat search_prospects tool is a free preview.",
      },
      {
        title: "Add one prospect",
        body: [
          "Use Add prospect for inbound leads or warm intros you already know.",
          "For bulk, use Import instead.",
        ],
      },
    ],
  },
  "smart-lists": {
    sections: [
      {
        title: "Create a smart list",
        steps: [
          "Open Discover → Smart lists.",
          "Name it and set optional filters (industry, country, seniority, headcount, tech, query).",
          "Choose a refresh cadence (off / daily / weekly) and save.",
          "Preview matches, then activate into a regular list for enrich/enroll.",
        ],
        note: "Smart lists save the filter set; activation copies current matches into a working list.",
      },
    ],
  },
  tam: {
    sections: [
      {
        title: "Create a TAM",
        steps: [
          "Open Discover → Market (TAM) → New TAM.",
          "Name the universe and base it on your ICP (or override segments).",
          "Recompute size and coverage on demand.",
        ],
      },
      {
        title: "Coverage funnel",
        body: [
          "activated → enriched → contacted → replied → deal.",
          "Drill any segment into a live list to export or enroll in a sequence.",
          "Turn on Signal overlay, then drill in — the list opens with badges already on.",
        ],
      },
    ],
  },
  enrichment: {
    sections: [
      {
        title: "Run enrichment",
        steps: [
          "From a list, click Enrich / Score / Verify, or open Activate → Enrichment.",
          "Watch job progress, failures, and credit spend.",
          "Open a job for row-level detail when something looks off.",
        ],
        note: "Credits are spent when providers find or verify contacts. Phone is typically score-gated.",
      },
    ],
  },
  "crm-hubspot": {
    sections: [
      {
        title: "Work the pipeline in Skout",
        body: [
          "CRM → Overview for snapshot metrics.",
          "Companies, Contacts, Deals, Tasks, Meetings, and Calendar live under CRM.",
          "Sequence call/task steps can create CRM tasks with dispositions.",
        ],
      },
      {
        title: "Connect HubSpot",
        steps: [
          "Open Settings → Connections → Integrations and choose HubSpot.",
          "Click Connect HubSpot and approve OAuth.",
          "Import: All contacts or a HubSpot list → pick/create a Skout list (free, up to 500 per run).",
          "Export: from a Skout list, push enriched contacts (1 credit per contact).",
          "Disconnect anytime on the same page.",
        ],
        note: "Server must have HUBSPOT_CLIENT_ID / HUBSPOT_CLIENT_SECRET. If Connect says “not configured”, ask an admin.",
      },
    ],
  },
  calling: {
    sections: [
      {
        title: "Set up click-to-call",
        steps: [
          "Open Settings → Calling.",
          "Save your agent phone number (E.164, e.g. +16505550100).",
          "Workspace must have Twilio configured (account SID, auth token, from number).",
        ],
        note: "Dial calls your phone first, then bridges to the prospect. If Twilio is Suspended, dials return Authenticate / 502 until unsuspended.",
      },
      {
        title: "Use calling",
        steps: [
          "From a contact or sequence Call step, click Dial.",
          "Pick up on your phone; Skout then rings the prospect.",
          "Log disposition on the related CRM task when the call ends.",
        ],
      },
    ],
  },
  "google-calendar": {
    sections: [
      {
        title: "Connect Google",
        steps: [
          "Open Settings → Integrations, and find Google Calendar at the top.",
          "Click Connect — you are redirected to Google OAuth (full page, not a popup).",
          "After redirect back, status shows Connected. No extra sync step.",
        ],
        note: "Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET on the API. Disconnect anytime on this page.",
      },
      {
        title: "Book meetings",
        body: [
          "From CRM → Meetings or Calendar, create a meeting with attendees.",
          "Skout creates a Google Calendar event with a real Meet link when connected.",
          "Optional meeting bot auto-join is controlled on Calling / workspace settings.",
        ],
      },
    ],
  },
  inbox: {
    sections: [
      {
        title: "Email folder",
        body: [
          "Inbox shows IMAP-synced threads. Use Sent / Outbox for outbound.",
          "Approve AI drafts to send; they appear under Sent.",
        ],
      },
      {
        title: "LinkedIn & WhatsApp",
        steps: [
          "Connect Unipile, then connect accounts under Deliverability.",
          "Switch Inbox tabs to LinkedIn or WhatsApp.",
          "Find people on LinkedIn or start a WhatsApp thread from the inbox tools.",
        ],
      },
    ],
  },
  team: {
    sections: [
      {
        title: "Invite teammates",
        steps: [
          "Open Settings → Team (owner/admin).",
          "Enter email, pick a role (owner / admin / member), send invite.",
          "Pending invites can complete via OTP or SSO. Cap is 50 members per workspace.",
        ],
      },
    ],
  },
  analytics: {
    sections: [
      {
        title: "Workspace analytics",
        body: [
          "Open Analytics for credit usage, enrichment performance, and list activity.",
          "Sequence-level open/click/reply lives on each sequence → Analytics tab.",
          "A/B experiment pages compare reply and completion rates by arm.",
        ],
      },
    ],
  },
  "automation-rules": {
    sections: [
      {
        title: "Auto-activation rules",
        steps: [
          "Open Settings → Automation rules → New rule.",
          "Choose a score threshold and optional signal.",
          "Action: activate, add to a list, and/or enroll in a sequence.",
          "Max 5 active rules so automation stays reviewable.",
        ],
      },
    ],
  },
  "alert-notifications": {
    sections: [
      {
        title: "Signal alerts",
        steps: [
          "Open Settings → Signal alerts → New alert.",
          "Pick signal types (funding, hiring, tech change, engagement decay, etc.).",
          "Scope to accounts you own or a list.",
        ],
      },
      {
        title: "Notification delivery",
        steps: [
          "Open Settings → Notifications.",
          "Choose in-app vs Slack per alert type.",
          "Connect Slack and send a test to confirm delivery.",
        ],
      },
    ],
  },
  "draft-auto-approve": {
    sections: [
      {
        title: "Thresholds",
        steps: [
          "Open Outreach → Draft auto-approve.",
          "Set minimum ICP score and draft confidence.",
          "Optionally mark lists as always-review (never auto-approve).",
        ],
        note: "Auto-approved drafts still appear in AI Review, tagged. Everything below threshold waits for a human.",
      },
    ],
  },
  "workbooks-v2": WORKBOOKS_V2,
};
