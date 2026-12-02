"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, BadgeCheck, Flame, Search, Sparkles } from "lucide-react";
import { FindEmailTool } from "@/components/email-intel/find-email-tool";
import { PatternsTool } from "@/components/email-intel/patterns-tool";
import { VerifyTool } from "@/components/email-intel/verify-tool";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";

type ToolId = "verify" | "find" | "patterns";

const tools: Array<{ id: ToolId; icon: typeof Search; title: string; youHave: string; youGet: string }> = [
  {
    id: "verify",
    icon: BadgeCheck,
    title: "Verify email",
    youHave: "An email address (or a list of them).",
    youGet: "Whether it exists and is safe to send to: mail server, catch-all and send-eligibility checks.",
  },
  {
    id: "find",
    icon: Search,
    title: "Find email",
    youHave: "A person's name and their company's domain.",
    youGet: "Their most likely address, checked against the mail server, with a confidence score.",
  },
  {
    id: "patterns",
    icon: Sparkles,
    title: "Email patterns",
    youHave: "A company's domain (and any name, to see it filled in).",
    youGet: "The address formats the company most likely uses, such as first.last@, ranked. Nothing is checked or sent.",
  },
];

const isTool = (v: string | null): v is ToolId => v === "verify" || v === "find" || v === "patterns";

export default function EmailIntelligencePage() {
  // Nothing is open until a tool is picked; then only that tool shows, with a way back.
  const [active, setActive] = useState<ToolId | null>(null);

  // The old /verify, /discover and /patterns pages redirect here with ?tool=; Back and Forward work too.
  useEffect(() => {
    const read = () => {
      const tool = new URLSearchParams(window.location.search).get("tool");
      setActive(isTool(tool) ? tool : null);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const open = (id: ToolId | null) => {
    setActive(id);
    window.history.pushState(null, "", id ? `${window.location.pathname}?tool=${id}` : window.location.pathname);
    window.scrollTo({ top: 0 });
  };

  const current = tools.find((t) => t.id === active);

  if (current) {
    return (
      <PageShell width="narrow">
        <button
          type="button"
          onClick={() => open(null)}
          className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Email tools
        </button>
        <PageHeader title={current.title} description={current.youGet} />
        {current.id === "verify" ? <VerifyTool /> : current.id === "find" ? <FindEmailTool /> : <PatternsTool />}
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        title="Email tools"
        description="Check an address, find one for a person, or see how a company formats its addresses."
      />

      <div className="grid gap-4 md:grid-cols-3">
        {tools.map((tool) => (
          <button
            key={tool.id}
            type="button"
            onClick={() => open(tool.id)}
            className="group flex h-full flex-col rounded-xl border border-border bg-card p-5 text-left transition-colors hover:border-primary/60 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <tool.icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="mt-4 font-serif text-xl leading-tight">{tool.title}</span>
            <span className="mt-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">You have:</span> {tool.youHave}
            </span>
            <span className="mt-1.5 flex-1 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">You get:</span> {tool.youGet}
            </span>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
              Open
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </button>
        ))}
      </div>

      <Link
        href="/warmup"
        className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50 hover:bg-accent/40"
      >
        <Flame className="h-4 w-4 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Email warm-up</span>
          <span className="block text-xs text-muted-foreground">Build sending reputation for your mailboxes before outreach.</span>
        </span>
        <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    </PageShell>
  );
}
