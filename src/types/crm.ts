/** Native CRM types — mirror Skout-AI-Backend/packages/shared/src/schemas.ts and apps/crm/src/routes/*. */

export type CompanyStatus = "active" | "customer" | "churned";
export type ContactLifecycleStage = "lead" | "mql" | "sql" | "customer";
export type DealStatus = "open" | "won" | "lost";
export type TaskPriority = "low" | "medium" | "high";
export type TaskStatus = "open" | "done" | "skipped";
export type TaskType = "call" | "email" | "follow-up" | "custom";
export type MeetingType = "call" | "video" | "in_person";
export type ActivityType = "note" | "call" | "email" | "meeting" | "stage_change";
export type CrmEntityType = "contact" | "company" | "deal";

/** R13.3 — per-field provenance on contacts/companies. "manual" always wins over auto-fill. */
export type FieldSource = "manual" | "enrichment" | "meeting_bot" | "call_note";
export interface FieldSourceEntry {
  source: FieldSource;
  confidence?: number;
  setAt: string;
}
export type FieldSourcesMap = Record<string, FieldSourceEntry>;

export interface CrmListEnvelope<T> {
  data: T[];
  total: number;
  workspaceId: string;
}

export interface Company {
  id: string;
  workspaceId: string;
  name: string;
  domain: string | null;
  industry: string | null;
  employeeCount: number | null;
  revenue: number | null;
  location: string | null;
  ownerId: string | null;
  status: CompanyStatus;
  contractEndDate: string | null;
  sourceProspectCompanyId: string | null;
  /** Where the company came from (lib/crm/lead-source). */
  leadSource?: string | null;
  leadSourceDetail?: string | null;
  fieldSources: FieldSourcesMap;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyInput {
  name: string;
  domain?: string;
  industry?: string;
  employeeCount?: number;
  revenue?: number;
  location?: string;
  ownerId?: string;
  status?: CompanyStatus;
  contractEndDate?: string;
  leadSource?: string | null;
  leadSourceDetail?: string | null;
}

export type CompanyPatch = Partial<CompanyInput>;

export interface Contact {
  id: string;
  workspaceId: string;
  companyId: string | null;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  title: string | null;
  linkedinUrl: string | null;
  ownerId: string | null;
  lifecycleStage: ContactLifecycleStage;
  sourceProspectId: string | null;
  fieldSources: FieldSourcesMap;
  createdAt: string;
  updatedAt: string;
}

export interface ContactInput {
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  title?: string;
  linkedinUrl?: string;
  companyId?: string;
  ownerId?: string;
  lifecycleStage?: ContactLifecycleStage;
}

export type ContactPatch = Partial<ContactInput>;

export interface PipelineStage {
  id: string;
  pipelineId: string;
  name: string;
  orderIndex: number;
  probability: number;
  isClosedWon: boolean;
  isClosedLost: boolean;
}

export interface Pipeline {
  id: string;
  workspaceId: string;
  name: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  stages: PipelineStage[];
}

export interface Deal {
  id: string;
  workspaceId: string;
  companyId: string | null;
  pipelineId: string;
  stageId: string;
  ownerId: string | null;
  name: string;
  amount: number | null;
  currency: string;
  closeDate: string | null;
  probability: number | null;
  status: DealStatus;
  leadSource?: string | null;
  leadSourceDetail?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DealInput {
  name: string;
  companyId: string;
  pipelineId?: string;
  stageId?: string;
  ownerId?: string;
  amount?: number;
  currency?: string;
  closeDate?: string;
  probability?: number;
  leadSource?: string | null;
  leadSourceDetail?: string | null;
}

export interface DealPatch {
  name?: string;
  companyId?: string;
  pipelineId?: string;
  stageId?: string;
  ownerId?: string;
  amount?: number;
  currency?: string;
  closeDate?: string;
  probability?: number;
  status?: DealStatus;
  leadSource?: string | null;
  leadSourceDetail?: string | null;
}

export interface CurrencyValue {
  currency: string;
  value: number;
}

export interface DealsSummary {
  workspaceId: string;
  openDeals: number;
  /** Open pipeline value, broken out per currency — never summed across currencies. */
  valueByCurrency: CurrencyValue[];
  stages: { stageId: string; name: string; count: number; valueByCurrency: CurrencyValue[] }[];
}

/** Closed deals of the last `months` calendar months. Amounts are never summed across currencies. */
export interface WinLossOutcome {
  count: number;
  valueByCurrency: CurrencyValue[];
  averageDaysToClose: number | null;
}

export interface WinLoss {
  workspaceId: string;
  months: number;
  won: WinLossOutcome;
  lost: WinLossOutcome;
  winRate: number | null;
  byMonth: { month: string; won: number; lost: number; wonValueByCurrency: CurrencyValue[] }[];
  byLeadSource: { source: string | null; won: number; lost: number }[];
  byOwner: { ownerId: string | null; ownerName: string | null; won: number; lost: number }[];
  recent: {
    id: string;
    name: string;
    companyName: string | null;
    outcome: "won" | "lost";
    amount: number | null;
    currency: string;
    closedAt: string;
  }[];
}

/** §8.12 CRM Intelligence — deal-scoped BuyingCommittee. Mirrors apps/crm's
 * buying-committee.routes.ts / buying-committee.service.ts. */
export type CommitteeMemberRole = "economic_buyer" | "champion" | "influencer" | "blocker" | "user" | "unknown";

export interface CommitteeMember {
  id: string;
  committeeId: string;
  contactId: string;
  role: CommitteeMemberRole;
  influence: number;
  notes: string | null;
}

export interface CommitteeMemberInput {
  contactId: string;
  role?: CommitteeMemberRole;
  influence?: number;
  notes?: string;
}

/** R20.4 — set after a sequence "call" step's call is placed; drives cadence branching. */
export type TaskDisposition = "connected" | "no_answer" | "voicemail" | "bad_number";

export interface Task {
  id: string;
  workspaceId: string;
  assignedTo: string | null;
  relatedEntityType: CrmEntityType | null;
  relatedEntityId: string | null;
  title: string;
  type: TaskType;
  dueDate: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  completedAt: string | null;
  disposition: TaskDisposition | null;
  /** Corpus prospectId for "call" sequence-step tasks — powers the "Call now" affordance. */
  prospectId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskInput {
  title: string;
  assignedTo?: string;
  relatedEntityType?: CrmEntityType;
  relatedEntityId?: string;
  type?: TaskType;
  dueDate?: string;
  priority?: TaskPriority;
}

export interface TaskPatch {
  title?: string;
  assignedTo?: string;
  relatedEntityType?: CrmEntityType;
  relatedEntityId?: string;
  type?: TaskType;
  dueDate?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  disposition?: TaskDisposition;
}

/** not_scheduled | scheduled | joining | in_call | completed | failed — see R16.2. */
export type MeetingBotStatus = "not_scheduled" | "scheduled" | "joining" | "in_call" | "completed" | "failed";

export interface MeetingInvitee {
  email: string;
  name?: string;
}

export type RsvpStatus = "needs-action" | "accepted" | "declined" | "tentative";

/** RSVP tracking for the .ics invite channel — isolated from `invitees` (the create-time
 *  input/Google-sync list). Empty when the meeting has no ICS attendees. */
export interface MeetingAttendee {
  email: string;
  name: string | null;
  rsvpStatus: RsvpStatus;
  respondedAt: string | null;
}

export interface Meeting {
  id: string;
  workspaceId: string;
  contactId: string | null;
  companyId: string | null;
  dealId: string | null;
  organizerId: string | null;
  title: string;
  scheduledAt: string;
  durationMinutes: number | null;
  meetingType: MeetingType;
  summary: string | null;
  outcome: string | null;
  /** R16.2 — Zoom/Meet/Teams join link the bot dials into. */
  meetingUrl: string | null;
  botExternalId: string | null;
  botStatus: MeetingBotStatus;
  /** R16.2 — opt-in auto-join; when true the meeting-auto-join worker schedules the bot on its own. */
  autoJoinBot: boolean;
  recordingUrl: string | null;
  transcriptUrl: string | null;
  transcript: string | null;
  invitees: MeetingInvitee[];
  attendees: MeetingAttendee[];
  googleEventId: string | null;
  icsUid: string | null;
  icsSequence: number;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingInput {
  title: string;
  scheduledAt: string;
  durationMinutes?: number;
  meetingType?: MeetingType;
  contactId?: string;
  companyId?: string;
  dealId?: string;
  organizerId?: string;
  summary?: string;
  outcome?: string;
  meetingUrl?: string;
  autoJoinBot?: boolean;
  invitees?: MeetingInvitee[];
  /** Set false to skip the immediate .ics invite email — e.g. when /schedule-google will invite
   *  these attendees instead. Defaults to true. Only meaningful on create. */
  sendIcsInvites?: boolean;
}

export type MeetingPatch = Partial<Omit<MeetingInput, "sendIcsInvites">>;

/** A scored prospect above the workspace's deal-promotion threshold, pending a decision to
 *  create a Company/Contact/Deal from it. Mirrors PendingCandidateDto in packages/crm-bridge. */
export interface PromotionCandidate {
  id: string;
  prospectId: string;
  score: number;
  fullName: string | null;
  companyName: string | null;
  createdAt: string;
}

export interface PromotionResult {
  companyId: string;
  contactId: string;
  dealId: string;
}

export interface Activity {
  id: string;
  workspaceId: string;
  entityType: CrmEntityType;
  entityId: string;
  activityType: ActivityType;
  subject: string | null;
  body: string | null;
  ownerId: string | null;
  occurredAt: string;
  createdAt: string;
}

export interface ActivityInput {
  entityType: CrmEntityType;
  entityId: string;
  activityType: ActivityType;
  subject?: string;
  body?: string;
}

export type AuditAction = "create" | "update" | "delete";

export interface AuditLog {
  id: string;
  workspaceId: string;
  actorId: string | null;
  action: AuditAction;
  entityType: CrmEntityType;
  entityId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  createdAt: string;
}

export interface DashboardOverview {
  workspaceId: string;
  companies: number;
  contacts: number;
  openDeals: number;
  valueByCurrency: CurrencyValue[];
  /** GTM revamp — Deal Distribution Donut. */
  stages: { stageId: string; name: string; count: number; valueByCurrency: CurrencyValue[] }[];
  openTasks: number;
  overdueTasks: number;
  dueTodayTasks: number;
  upcomingMeetings: number;
  recentActivities: Activity[];
}

/** GTM revamp — Pipeline Velocity chart. "New pipeline created per day" — see
 * DealsService.pipelineVelocity in apps/crm for why this isn't a historical open-value snapshot. */
export interface PipelineVelocityPoint {
  date: string;
  value: number;
}

/** R14.3 — internal "switching cost" moat metric. Owner/admin only. */
export interface SwitchingCost {
  workspaceId: string;
  totalContacts: number;
  nativeLinkedContacts: number;
  totalCompanies: number;
  nativeLinkedCompanies: number;
  nativeLinkRatePct: number;
  /** R14.3 — trailing-7-day HubSpot export volume (distinct prospects exported). */
  hubspotExportVolume7d: number;
  /** R14.3 — trailing-7-day CSV list-export count. */
  csvExportVolume7d: number;
  note: string;
}

export interface StaleDealSummary {
  id: string;
  name: string;
  amount: number | null;
  currency: string;
  daysSinceUpdate: number;
}

export interface MissingStakeholderEvidence {
  role: string;
  contactId: string;
  contactName: string;
  ruleTriggered: string;
  computedAt: string;
}

export interface MissingStakeholderDealSummary {
  id: string;
  name: string;
  amount: number | null;
  currency: string;
  companyId: string;
  companyName: string;
  evidence: MissingStakeholderEvidence[];
}

export interface DisengagementFlag {
  id: string;
  companyId: string;
  companyName: string;
  daysSinceActivity: number;
  lastActivityAt: string | null;
  rule: string;
  computedAt: string;
}

export interface RenewalRiskFlag {
  id: string;
  dealId: string;
  dealName: string;
  companyId: string;
  companyName: string;
  contractEndDate: string;
  daysUntilExpiry: number;
  rule: string;
  computedAt: string;
  amount: number | null;
  currency: string;
}

export interface ExpansionSignalFlag {
  id: string;
  companyId: string;
  companyName: string;
  signalType: string;
  detectedAt: string;
  rule: string;
  computedAt: string;
}

export interface RepActivitySummary {
  userId: string | null;
  name: string;
  activityCount7d: number;
}

/** R19.1 — CRO Copilot admin-only exec rollup. */
export interface CroSummary {
  workspaceId: string;
  overview: DashboardOverview;
  switchingCost: SwitchingCost;
  staleDeals: StaleDealSummary[];
  repActivity: RepActivitySummary[];
  generatedAt: string;
}