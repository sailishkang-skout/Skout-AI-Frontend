"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Building2, Check, Loader2, Plus, UserPlus, Zap } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { formatQueryError, useApiFetch, useAuthReady } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useEmailIntelApi } from "@/lib/email-intel";
import {
  COMPANY_SIZE_BUCKETS,
  COMPANY_STAGE_OPTIONS,
  COUNTRIES,
  DEPARTMENT_OPTIONS,
  INDUSTRIES,
  JOB_FUNCTION_OPTIONS,
  LAST_FUNDING_ROUND_OPTIONS,
  REVENUE_RANGES,
  SENIORITY_OPTIONS,
} from "@/lib/search-constants";
import type { ManualProspectInput, ManualProspectResponse } from "@/types/api";

const TECH_CRM_OPTIONS = ["HubSpot", "Salesforce", "Pipedrive", "Zoho", "Close", "Copper", "Other"];

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="text-sm font-medium text-foreground">
      {children}
      {required && <span className="ml-0.5 text-destructive">*</span>}
    </label>
  );
}

/**
 * One part of the form: its name and purpose on the left, its fields on the right, so the page uses
 * the full width like the rest of the app instead of a narrow stack of cards.
 */
function FormSection({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-4 border-t border-border/70 pt-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <div>
        <h2 className="font-serif text-xl leading-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <Card>
        <CardContent className={cn("p-5 sm:p-6", className)}>{children}</CardContent>
      </Card>
    </section>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel required={required}>{label}</FieldLabel>
      {children}
    </div>
  );
}

function SelectField({
  label,
  required,
  value,
  onChange,
  placeholder,
  options,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: { label: string; value: string }[];
}) {
  return (
    <Field label={label} required={required}>
      <select
        className="flex h-10 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

type ContactForm = {
  fullName: string;
  jobTitle: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  department: string;
  seniority: string;
  jobFunction: string;
  yearsAtCompany: string;
  yearsInRole: string;
  previousCompany: string;
};

type CompanyForm = {
  companyName: string;
  companyDomain: string;
  industry: string;
  subIndustry: string;
  companyDescription: string;
  keywords: string;
  country: string;
  state: string;
  city: string;
  companySize: string;
  employeeCount: string;
  companyStage: string;
};

type FundingForm = {
  annualRevenue: string;
  revenueRange: string;
  totalFundingRaised: string;
  lastFundingDate: string;
  lastFundingRound: string;
  investors: string;
};

type TechForm = {
  crmUsed: string;
  techStackKeywords: string;
};

/** A company as the API lists it for the "Current company" picker. */
type CompanyOption = {
  companyId: string;
  name: string;
  domain: string;
  source: "manual" | "prospects";
  details?: Record<string, unknown>;
};

const EMPTY_CONTACT: ContactForm = {
  fullName: "", jobTitle: "", email: "", phone: "", linkedinUrl: "",
  department: "", seniority: "", jobFunction: "", yearsAtCompany: "", yearsInRole: "", previousCompany: "",
};

const EMPTY_COMPANY: CompanyForm = {
  companyName: "", companyDomain: "", industry: "", subIndustry: "", companyDescription: "",
  keywords: "", country: "", state: "", city: "", companySize: "", employeeCount: "", companyStage: "",
};

const EMPTY_FUNDING: FundingForm = {
  annualRevenue: "", revenueRange: "", totalFundingRaised: "", lastFundingDate: "", lastFundingRound: "", investors: "",
};

const EMPTY_TECH: TechForm = { crmUsed: "", techStackKeywords: "" };

const trim = (s: string) => s.trim() || undefined;
const num = (s: string) => (s.trim() ? Number(s) : undefined);
const tags = (s: string) => (s.trim() ? s.split(",").map((t) => t.trim()).filter(Boolean) : undefined);

function buildPersonPayload(contact: ContactForm, company: CompanyOption): ManualProspectInput {
  return {
    fullName: contact.fullName.trim(),
    jobTitle: trim(contact.jobTitle),
    email: trim(contact.email),
    phone: trim(contact.phone),
    linkedinUrl: trim(contact.linkedinUrl),
    department: trim(contact.department),
    seniority: trim(contact.seniority),
    jobFunction: trim(contact.jobFunction),
    yearsAtCompany: num(contact.yearsAtCompany),
    yearsInRole: num(contact.yearsInRole),
    previousCompany: trim(contact.previousCompany),
    // The rest of the company's details come from the saved company, on the server.
    companyName: company.name,
    companyDomain: company.domain,
  };
}

function buildCompanyPayload(company: CompanyForm, funding: FundingForm, tech: TechForm) {
  return {
    name: company.companyName.trim(),
    domain: company.companyDomain.trim(),
    industry: trim(company.industry),
    subIndustry: trim(company.subIndustry),
    companyDescription: trim(company.companyDescription),
    keywords: tags(company.keywords),
    country: trim(company.country),
    state: trim(company.state),
    city: trim(company.city),
    companySize: trim(company.companySize),
    employeeCount: num(company.employeeCount),
    companyStage: trim(company.companyStage),
    annualRevenue: trim(funding.annualRevenue),
    revenueRange: trim(funding.revenueRange),
    totalFundingRaised: trim(funding.totalFundingRaised),
    lastFundingDate: trim(funding.lastFundingDate),
    lastFundingRound: trim(funding.lastFundingRound),
    investors: tags(funding.investors),
    crmUsed: trim(tech.crmUsed),
    techStackKeywords: tags(tech.techStackKeywords),
  };
}

const toOption = (c: CompanyOption): ComboboxOption => ({ value: c.companyId, label: c.name, detail: c.domain });

type Mode = "person" | "company";

export default function AddProspectPage() {
  const api = useApiFetch();
  const authReady = useAuthReady();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("person");
  // ?mode=company opens straight on Add company (the Add prospects menu links there).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") === "company") setMode("company");
  }, []);
  // Set when "Add a new company" was chosen while adding a person: saving the company goes back to the person.
  const [returnToPerson, setReturnToPerson] = useState(false);

  const [contact, setContact] = useState<ContactForm>(EMPTY_CONTACT);
  const [currentCompany, setCurrentCompany] = useState<CompanyOption | null>(null);
  const [companyQuery, setCompanyQuery] = useState("");
  const [company, setCompany] = useState<CompanyForm>(EMPTY_COMPANY);
  const [funding, setFunding] = useState<FundingForm>(EMPTY_FUNDING);
  const [tech, setTech] = useState<TechForm>(EMPTY_TECH);
  const [saved, setSaved] = useState<ManualProspectResponse | null>(null);
  const [savedCompany, setSavedCompany] = useState<CompanyOption | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [emailCheck, setEmailCheck] = useState<string | null>(null);
  const emailIntel = useEmailIntelApi();

  const setC = <K extends keyof ContactForm>(k: K, v: ContactForm[K]) => setContact((p) => ({ ...p, [k]: v }));
  const setCo = <K extends keyof CompanyForm>(k: K, v: CompanyForm[K]) => setCompany((p) => ({ ...p, [k]: v }));
  const setF = <K extends keyof FundingForm>(k: K, v: FundingForm[K]) => setFunding((p) => ({ ...p, [k]: v }));
  const setT = <K extends keyof TechForm>(k: K, v: TechForm[K]) => setTech((p) => ({ ...p, [k]: v }));

  const companies = useQuery({
    queryKey: ["prospect-companies", companyQuery],
    queryFn: () =>
      api<{ data: CompanyOption[] }>(`/api/v1/prospects/companies?q=${encodeURIComponent(companyQuery)}`).then((r) => r.data),
    enabled: authReady && mode === "person",
    staleTime: 30_000,
  });

  const switchMode = (next: Mode) => {
    setMode(next);
    setFormError(null);
    if (next === "person") setReturnToPerson(false);
  };

  const startNewCompany = () => {
    // Carry what was typed in the picker over as the new company's name.
    setCompany({ ...EMPTY_COMPANY, companyName: companyQuery.trim() });
    setFunding(EMPTY_FUNDING);
    setTech(EMPTY_TECH);
    setReturnToPerson(true);
    setMode("company");
    setFormError(null);
  };

  const save = useMutation({
    mutationFn: () =>
      api<ManualProspectResponse>("/api/v1/prospects/manual", {
        method: "POST",
        body: JSON.stringify(buildPersonPayload(contact, currentCompany!)),
      }),
    onSuccess: (data) => {
      setSaved(data);
      setFormError(null);
    },
    onError: (err) => setFormError(formatQueryError(err, "Something went wrong. Please check the details and try again.")),
  });

  const saveCompany = useMutation({
    mutationFn: () =>
      api<{ data: CompanyOption }>("/api/v1/prospects/companies", {
        method: "POST",
        body: JSON.stringify(buildCompanyPayload(company, funding, tech)),
      }).then((r) => r.data),
    onSuccess: (data) => {
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["prospect-companies"] });
      if (returnToPerson) {
        setCurrentCompany(data);
        setReturnToPerson(false);
        setMode("person");
      } else {
        setSavedCompany(data);
      }
    },
    onError: (err) => setFormError(formatQueryError(err, "Couldn't save the company. Please check the details and try again.")),
  });

  const verifyEmail = useMutation({
    mutationFn: () => emailIntel.verify(contact.email.trim()),
    onSuccess: (res) => {
      const status = res.verificationStatus?.status ?? "UNKNOWN";
      const decision = res.sendEligibility?.decision;
      const allowed = res.sendEligibility?.allowed;
      setEmailCheck(
        allowed
          ? `${status} · safe to send${decision ? ` (${decision})` : ""}`
          : `${status}${decision ? ` · ${decision}` : ""} — review before outreach`
      );
    },
    onError: () => setEmailCheck("Could not reach Email Intelligence. You can still save the prospect."),
  });

  const canSave = contact.fullName.trim().length > 0 && Boolean(currentCompany) && !save.isPending;
  const canSaveCompany = company.companyName.trim().length > 0 && company.companyDomain.trim().length > 0 && !saveCompany.isPending;

  const resetPerson = () => {
    setSaved(null);
    setContact(EMPTY_CONTACT);
    setEmailCheck(null);
  };

  if (saved) {
    return (
      <PageShell width="narrow">
        <PageHeader title="Prospect saved" description="The prospect has been added to your workspace." />
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <Check className="h-7 w-7 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-lg font-semibold">{contact.fullName}</p>
              {saved.jobId && (
                <p className="text-sm text-muted-foreground">
                  Enrichment {saved.jobStatus ?? "started"}
                  {saved.creditsUsed != null ? ` · ${saved.creditsUsed} credits` : ""}
                </p>
              )}
              {contact.email && <p className="text-sm text-muted-foreground">{contact.email}</p>}
              {currentCompany && <p className="text-sm text-muted-foreground">{currentCompany.name}</p>}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link
                href="/enrichment"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Zap className="h-4 w-4" />
                Enrich this prospect
              </Link>
              <Button variant="outline" onClick={resetPerson}>
                <UserPlus className="h-4 w-4" />
                Add another at {currentCompany?.name ?? "this company"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageShell>
    );
  }

  if (savedCompany) {
    return (
      <PageShell width="narrow">
        <PageHeader title="Company saved" description="People you add can now pick it as their current company." />
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <Building2 className="h-7 w-7 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-lg font-semibold">{savedCompany.name}</p>
              <p className="text-sm text-muted-foreground">{savedCompany.domain}</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                onClick={() => {
                  setCurrentCompany(savedCompany);
                  setSavedCompany(null);
                  switchMode("person");
                }}
              >
                <UserPlus className="h-4 w-4" />
                Add a person at {savedCompany.name}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setSavedCompany(null);
                  setCompany(EMPTY_COMPANY);
                  setFunding(EMPTY_FUNDING);
                  setTech(EMPTY_TECH);
                }}
              >
                <Plus className="h-4 w-4" />
                Add another company
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageShell>
    );
  }

  const companyOptions = (companies.data ?? []).map(toOption);

  return (
    <PageShell>
      <PageHeader
        title={mode === "person" ? "Add prospect" : "Add company"}
        description={
          mode === "person"
            ? "Add a person who isn\u2019t in search. Pick the company they work at, or add it first."
            : "Add a company once; everyone you add who works there shares its details."
        }
      />

      <div className="inline-flex self-start rounded-lg bg-muted p-[3px]" role="tablist" aria-label="What to add">
        {(
          [
            ["person", "Add person", UserPlus],
            ["company", "Add company", Building2],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => switchMode(key)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-sm font-semibold",
              mode === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {formError && <Alert variant="error">{formError}</Alert>}

      {mode === "person" ? (
        <>
          {/* ── Current company ── */}
          <FormSection title="Current company" description="Where do they work now? Pick a company already in your workspace." className="flex flex-col gap-3">
              <Field label="Company" required>
                <Combobox
                  aria-label="Current company"
                  value={currentCompany?.companyId ?? ""}
                  selected={currentCompany ? toOption(currentCompany) : null}
                  onChange={(id) => setCurrentCompany((companies.data ?? []).find((c) => c.companyId === id) ?? null)}
                  options={companyOptions}
                  onSearch={setCompanyQuery}
                  loading={companies.isFetching}
                  placeholder="Choose a company…"
                  searchPlaceholder="Search by name or domain…"
                  emptyText="No company by that name yet."
                />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {currentCompany
                    ? `${currentCompany.domain}${currentCompany.source === "manual" ? " · added by hand" : " · from people in your workspace"}`
                    : "Not listed? Add the company first; you'll come straight back here."}
                </p>
                <Button type="button" variant="outline" size="sm" onClick={startNewCompany}>
                  <Plus className="h-4 w-4" />
                  Add a new company
                </Button>
              </div>
          </FormSection>

        {/* ── Contact Information ── */}
        <FormSection title="Contact information" description="Who is this person?" className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Full name" required>
                <Input
                  placeholder="e.g. Jane Smith"
                  value={contact.fullName}
                  onChange={(e) => setC("fullName", e.target.value)}
                />
              </Field>
            </div>

            <Field label="Job title">
              <Input
                placeholder="e.g. VP of Sales"
                value={contact.jobTitle}
                onChange={(e) => setC("jobTitle", e.target.value)}
              />
            </Field>

            <SelectField
              label="Seniority"
              value={contact.seniority}
              onChange={(v) => setC("seniority", v)}
              placeholder="Select seniority…"
              options={SENIORITY_OPTIONS}
            />

            <SelectField
              label="Department"
              value={contact.department}
              onChange={(v) => setC("department", v)}
              placeholder="Select department…"
              options={DEPARTMENT_OPTIONS.map((d) => ({ label: d, value: d }))}
            />

            <SelectField
              label="Job function"
              value={contact.jobFunction}
              onChange={(v) => setC("jobFunction", v)}
              placeholder="Select function…"
              options={JOB_FUNCTION_OPTIONS.map((f) => ({ label: f, value: f }))}
            />

            <Field label="Email">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="email"
                  placeholder="jane@company.com"
                  value={contact.email}
                  onChange={(e) => {
                    setC("email", e.target.value);
                    setEmailCheck(null);
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!contact.email.trim() || verifyEmail.isPending}
                  onClick={() => verifyEmail.mutate()}
                >
                  {verifyEmail.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Verify
                </Button>
              </div>
              {emailCheck && (
                <p className="text-xs text-muted-foreground">{emailCheck}</p>
              )}
            </Field>

            <Field label="Phone">
              <Input
                type="tel"
                placeholder="+1 555 000 0000"
                value={contact.phone}
                onChange={(e) => setC("phone", e.target.value)}
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="LinkedIn URL">
                <Input
                  type="url"
                  placeholder="https://linkedin.com/in/janesmith"
                  value={contact.linkedinUrl}
                  onChange={(e) => setC("linkedinUrl", e.target.value)}
                />
              </Field>
            </div>

            <Field label="Years at company">
              <Input
                type="number"
                min={0}
                placeholder="e.g. 3"
                value={contact.yearsAtCompany}
                onChange={(e) => setC("yearsAtCompany", e.target.value)}
              />
            </Field>

            <Field label="Years in role">
              <Input
                type="number"
                min={0}
                placeholder="e.g. 1"
                value={contact.yearsInRole}
                onChange={(e) => setC("yearsInRole", e.target.value)}
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Previous company">
                <Input
                  placeholder="e.g. Salesforce"
                  value={contact.previousCompany}
                  onChange={(e) => setC("previousCompany", e.target.value)}
                />
              </Field>
            </div>
        </FormSection>


          <div className="flex flex-col gap-3 border-t border-border/70 pt-6 sm:flex-row sm:items-center sm:justify-end">
            <p className="text-xs text-muted-foreground">
              <span className="font-medium">Full name</span> and <span className="font-medium">company</span> are required.
            </p>
            <Button onClick={() => save.mutate()} disabled={!canSave} className="w-full sm:w-auto" size="lg">
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Save prospect
            </Button>
          </div>
        </>
      ) : (
        <>
        {/* ── Company Information ── */}
        <FormSection title="Company information" description="Who they are and where they are." className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name" required>
              <Input
                placeholder="e.g. Acme Corp"
                value={company.companyName}
                onChange={(e) => setCo("companyName", e.target.value)}
              />
            </Field>

            <Field label="Website / domain" required>
              <Input
                placeholder="e.g. acme.com"
                value={company.companyDomain}
                onChange={(e) => setCo("companyDomain", e.target.value)}
              />
            </Field>

            <SelectField
              label="Industry"
              value={company.industry}
              onChange={(v) => setCo("industry", v)}
              placeholder="Select industry…"
              options={INDUSTRIES.map((i) => ({ label: i, value: i }))}
            />

            <Field label="Sub-industry">
              <Input
                placeholder="e.g. CRM Software"
                value={company.subIndustry}
                onChange={(e) => setCo("subIndustry", e.target.value)}
              />
            </Field>

            <SelectField
              label="Country"
              value={company.country}
              onChange={(v) => setCo("country", v)}
              placeholder="Select country…"
              options={COUNTRIES}
            />

            <Field label="State / Province">
              <Input
                placeholder="e.g. California"
                value={company.state}
                onChange={(e) => setCo("state", e.target.value)}
              />
            </Field>

            <Field label="City">
              <Input
                placeholder="e.g. San Francisco"
                value={company.city}
                onChange={(e) => setCo("city", e.target.value)}
              />
            </Field>

            <SelectField
              label="Company size"
              value={company.companySize}
              onChange={(v) => setCo("companySize", v)}
              placeholder="Select size…"
              options={COMPANY_SIZE_BUCKETS.map((b) => ({ label: b.label, value: b.value }))}
            />

            <Field label="Employee count">
              <Input
                type="number"
                min={1}
                placeholder="e.g. 250"
                value={company.employeeCount}
                onChange={(e) => setCo("employeeCount", e.target.value)}
              />
            </Field>

            <SelectField
              label="Company stage"
              value={company.companyStage}
              onChange={(v) => setCo("companyStage", v)}
              placeholder="Select stage…"
              options={COMPANY_STAGE_OPTIONS}
            />

            <div className="sm:col-span-2">
              <Field label="Keywords">
                <Input
                  placeholder="Comma-separated, e.g. AI, B2B, SaaS"
                  value={company.keywords}
                  onChange={(e) => setCo("keywords", e.target.value)}
                />
              </Field>
            </div>

            <div className="sm:col-span-2">
              <Field label="Company description">
                <textarea
                  rows={3}
                  placeholder="Brief description of what the company does…"
                  className="flex w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  value={company.companyDescription}
                  onChange={(e) => setCo("companyDescription", e.target.value)}
                />
              </Field>
            </div>
        </FormSection>

        {/* ── Revenue & Funding ── */}
        <FormSection title="Revenue & funding" description="Financial details (all optional)." className="grid gap-4 sm:grid-cols-2">
            <Field label="Annual revenue">
              <Input
                placeholder="e.g. $5M"
                value={funding.annualRevenue}
                onChange={(e) => setF("annualRevenue", e.target.value)}
              />
            </Field>

            <SelectField
              label="Revenue range"
              value={funding.revenueRange}
              onChange={(v) => setF("revenueRange", v)}
              placeholder="Select range…"
              options={REVENUE_RANGES.map((r) => ({ label: r.label, value: r.value }))}
            />

            <Field label="Total funding raised">
              <Input
                placeholder="e.g. $20M"
                value={funding.totalFundingRaised}
                onChange={(e) => setF("totalFundingRaised", e.target.value)}
              />
            </Field>

            <SelectField
              label="Last funding round"
              value={funding.lastFundingRound}
              onChange={(v) => setF("lastFundingRound", v)}
              placeholder="Select round…"
              options={LAST_FUNDING_ROUND_OPTIONS}
            />

            <Field label="Last funding date">
              <Input
                type="date"
                value={funding.lastFundingDate}
                onChange={(e) => setF("lastFundingDate", e.target.value)}
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Investors">
                <Input
                  placeholder="Comma-separated, e.g. Sequoia, a16z"
                  value={funding.investors}
                  onChange={(e) => setF("investors", e.target.value)}
                />
              </Field>
            </div>
        </FormSection>

        {/* ── Technology ── */}
        <FormSection title="Technology" description="What they run on (optional)." className="grid gap-4 sm:grid-cols-2">
            <Field label="Tech stack">
              <Input
                placeholder="Comma-separated, e.g. AWS, React, Stripe"
                value={tech.techStackKeywords}
                onChange={(e) => setT("techStackKeywords", e.target.value)}
              />
            </Field>
            <SelectField
              label="CRM used"
              value={tech.crmUsed}
              onChange={(v) => setT("crmUsed", v)}
              placeholder="Select CRM…"
              options={TECH_CRM_OPTIONS.map((o) => ({ label: o, value: o }))}
            />
        </FormSection>

          <div className="flex flex-col gap-3 border-t border-border/70 pt-6 sm:flex-row sm:items-center sm:justify-end">
            {returnToPerson && (
              <Button type="button" variant="ghost" onClick={() => switchMode("person")}>
                Back to the person
              </Button>
            )}
            <p className="text-xs text-muted-foreground">
              <span className="font-medium">Name</span> and <span className="font-medium">domain</span> are required.
            </p>
            <Button onClick={() => saveCompany.mutate()} disabled={!canSaveCompany} className="w-full sm:w-auto" size="lg">
              {saveCompany.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
              {returnToPerson ? "Save company and continue" : "Save company"}
            </Button>
          </div>
        </>
      )}
    </PageShell>
  );
}
