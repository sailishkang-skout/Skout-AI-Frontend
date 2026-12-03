"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PUBLIC_API_BASE_URL, PUBLIC_API_DOCS_URL, useDeveloperApi, type ApiKeyView } from "@/lib/developer-api";
import { API_KEYS_QUERY_KEY } from "./api-keys-card";

const PLACEHOLDER_KEY = "sk_test_your_key";

type Example = "usage" | "search";

const EXAMPLES: Record<Example, { label: string; note: string; scope: string }> = {
  usage: { label: "Check your balance", note: "Free. Needs the usage:read scope.", scope: "usage:read" },
  search: {
    label: "Search people",
    note: "Needs the search:read scope. A test key returns sample data for free; a live key spends credits.",
    scope: "search:read",
  },
};

/**
 * The key the example uses: a usable test key, never the full key. Live keys sign each request instead of
 * sending the key (security review F-6), so a one-line curl only works with a test key.
 */
export function quickstartKey(keys: ApiKeyView[]): ApiKeyView | null {
  return keys.find((k) => k.type === "test" && (k.status === "active" || k.status === "grace")) ?? null;
}

export function quickstartSnippet(example: Example, maskedKey: string): string {
  const head = [`export SKOUT_API_KEY="${maskedKey}"  # paste your full key here`, ""];
  if (example === "usage") {
    return [...head, `curl ${PUBLIC_API_BASE_URL}/usage \\`, `  -H "Authorization: Bearer $SKOUT_API_KEY"`].join("\n");
  }
  return [
    ...head,
    `curl ${PUBLIC_API_BASE_URL}/people/search \\`,
    `  -H "Authorization: Bearer $SKOUT_API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"job_title": "Head of Sales", "country": "India", "limit": 5}'`,
  ].join("\n");
}

/**
 * PAPI-085 (UI-6): a first call in a minute. Shows a curl example with the base URL and the masked
 * key of one of the workspace's keys (the full key is only ever shown once, at creation), and links
 * to the docs.
 */
export function ApiQuickstartCard() {
  const api = useDeveloperApi();
  const keys = useQuery({ queryKey: API_KEYS_QUERY_KEY, queryFn: api.listKeys });
  const [example, setExample] = useState<Example>("usage");
  const [copied, setCopied] = useState(false);
  const key = quickstartKey(keys.data?.data ?? []);
  const snippet = quickstartSnippet(example, key?.masked_key ?? PLACEHOLDER_KEY);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-5 w-5 text-primary" aria-hidden />
            <CardTitle>Quickstart</CardTitle>
          </div>
          <a
            href={PUBLIC_API_DOCS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline"
          >
            API docs <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
        <CardDescription>
          Every request goes to <code className="font-mono text-xs">{PUBLIC_API_BASE_URL}</code> with your key in the{" "}
          <code className="font-mono text-xs">Authorization</code> header.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <div role="tablist" aria-label="Example" className="flex gap-2">
          {(Object.keys(EXAMPLES) as Example[]).map((e) => (
            <Button key={e} role="tab" aria-selected={example === e} size="sm" variant={example === e ? "default" : "outline"} onClick={() => setExample(e)}>
              {EXAMPLES[e].label}
            </Button>
          ))}
        </div>

        <div className="relative">
          <pre className="overflow-x-auto rounded-lg bg-muted p-4 pr-12 font-mono text-xs leading-relaxed" data-testid="quickstart-snippet">
            {snippet}
          </pre>
          <Button size="sm" variant="ghost" className="absolute right-2 top-2" onClick={copy} aria-label="Copy example">
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          {EXAMPLES[example].note}{" "}
          {key
            ? `The example uses your key "${key.name}". For security we only show its first characters; paste the full key you saved when you created it.`
            : "Create a test key above first; test keys are free and return sample data. Live keys sign each request instead of sending the key: see the API docs."}
        </p>
      </CardContent>
    </Card>
  );
}
