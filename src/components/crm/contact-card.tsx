"use client";

import Link from "next/link";
import { Linkedin, Loader2, Trash2 } from "lucide-react";
import { FitRing } from "@/components/prospects/search/fit-ring";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Company, Contact, ContactLifecycleStage } from "@/types/crm";

const STAGE_LABEL: Record<ContactLifecycleStage, string> = {
  lead: "Lead",
  mql: "MQL",
  sql: "SQL",
  customer: "Customer",
};
const STAGE_TONE: Record<ContactLifecycleStage, BadgeProps["tone"]> = {
  lead: "muted",
  mql: "info",
  sql: "default",
  customer: "success",
};

/** Same card as a prospect search result, for someone already in the CRM. */
export function ContactCard({
  contact,
  company,
  onDelete,
  deleting,
}: {
  contact: Contact;
  company?: Company;
  /** Omitted when the user may not delete. */
  onDelete?: () => void;
  deleting?: boolean;
}) {
  const name = `${contact.firstName} ${contact.lastName ?? ""}`.trim();
  const href = `/crm/contacts/${contact.id}`;
  // Only web links: the value can come from an import.
  const linkedin = contact.linkedinUrl && /^https?:\/\//i.test(contact.linkedinUrl) ? contact.linkedinUrl : null;
  return (
    <article className="relative flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary">
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          disabled={deleting}
          className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
          aria-label={`Delete ${name}`}
        >
          {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
        </button>
      )}
      <div className="flex items-center gap-3.5 pr-8">
        <FitRing name={name} size={64} stroke={4} title={name} />
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <Link href={href} className="truncate text-sm font-semibold hover:text-primary hover:underline">
              {name}
            </Link>
            {linkedin && (
              <a href={linkedin} target="_blank" rel="noopener noreferrer" aria-label={`${name} on LinkedIn`} className="shrink-0 text-[#4f8fe8] hover:opacity-80">
                <Linkedin className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
          <p className="truncate text-xs text-muted-foreground">{contact.title || "—"}</p>
          <Badge tone={STAGE_TONE[contact.lifecycleStage]} className="mt-1">
            {STAGE_LABEL[contact.lifecycleStage]}
          </Badge>
        </div>
      </div>
      <div className="space-y-1 text-[13px]">
        <div className="flex justify-between gap-2">
          <span className="truncate font-semibold">{company?.name ?? "—"}</span>
          <span className="shrink-0 text-muted-foreground">{company?.location}</span>
        </div>
        <p className="truncate text-xs text-muted-foreground">{company?.industry ?? " "}</p>
      </div>
      <dl className="space-y-1.5 rounded-xl bg-background p-2.5">
        {(
          [
            ["Email", contact.email, `mailto:${contact.email}`],
            ["Phone", contact.phone, `tel:${contact.phone?.replace(/[^+\d]/g, "")}`],
          ] as const
        ).map(([label, value, link]) => (
          <div key={label} className="flex min-h-[28px] items-center justify-between gap-2">
            <dt className="text-[11px] text-muted-foreground">{label}</dt>
            <dd className="min-w-0">
              {value ? (
                <a href={link} title={value} className="block truncate font-mono text-xs hover:text-primary hover:underline">
                  {value}
                </a>
              ) : (
                <span className="text-xs text-muted-foreground">Not added</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <Link href={href} aria-label={`Open ${name}`} className={buttonVariants({ variant: "outline", size: "sm", className: "mt-auto w-full" })}>
        Details
      </Link>
    </article>
  );
}
