"use client";

/** CORE-4: browse, filter and open actions. */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionKind } from "@/core/provider";
import type { ActionSummary } from "@/server/handlers/actions";
import { KindBadge, MethodBadge } from "./badges";
import { useSession } from "./session-context";

const KINDS: (ActionKind | "all")[] = ["all", "read", "write", "destructive"];

/** CORE-4.3: text matches name, description, category or path; kind narrows further. */
export function filterActions(actions: ActionSummary[], text: string, kind: ActionKind | "all"): ActionSummary[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return actions.filter((a) => {
    if (kind !== "all" && a.kind !== kind) return false;
    const haystack = `${a.name} ${a.description} ${a.category} ${a.path} ${a.id}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

export function groupByCategory(actions: ActionSummary[]): [string, ActionSummary[]][] {
  const groups = new Map<string, ActionSummary[]>();
  for (const a of actions) groups.set(a.category, [...(groups.get(a.category) ?? []), a]);
  return [...groups];
}

const anchor = (category: string) => `cat-${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

export function ActionCatalog() {
  const { provider, actions } = useSession();
  const warning = useSearchParams().get("warning");
  const [text, setText] = useState("");
  const [kind, setKind] = useState<ActionKind | "all">("all");
  const query = useDeferredValue(text);

  const groups = useMemo(() => groupByCategory(filterActions(actions, query, kind)), [actions, query, kind]);
  const total = groups.reduce((n, [, list]) => n + list.length, 0);

  return (
    <div className="flex flex-col gap-6">
      {warning && (
        <Alert role="status">
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Actions</h1>
        <p className="text-muted-foreground">
          {actions.length} actions for {provider.name}. Pick one to fill in its inputs and run it.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          placeholder="Filter actions, e.g. transfers or merchant"
          aria-label="Filter actions"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="max-w-sm"
        />
        <div role="group" aria-label="Filter by kind" className="flex gap-1">
          {KINDS.map((k) => (
            <Button
              key={k}
              size="sm"
              variant={kind === k ? "default" : "outline"}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {k === "all" ? "All" : k[0].toUpperCase() + k.slice(1)}
            </Button>
          ))}
        </div>
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {total} shown
        </span>
      </div>

      <div className="grid gap-8 md:grid-cols-[12rem_1fr]">
        <nav aria-label="Categories" className="hidden md:block">
          <ul className="sticky top-4 flex flex-col gap-1 text-sm">
            {groups.map(([category, list]) => (
              <li key={category}>
                <a href={`#${anchor(category)}`} className="flex justify-between rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                  {category}
                  <span>{list.length}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex flex-col gap-8">
          {groups.length === 0 && <p className="text-muted-foreground">No actions match.</p>}
          {groups.map(([category, list]) => (
            <section key={category} aria-labelledby={anchor(category)} className="flex flex-col gap-2">
              <h2 id={anchor(category)} className="scroll-mt-4 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                {category}
              </h2>
              <ul className="divide-y rounded-xl border">
                {list.map((a) => (
                  <li key={a.id}>
                    <ActionRow providerId={provider.id} action={a} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function ActionRow({ providerId, action }: { providerId: string; action: ActionSummary }) {
  const body = (
    <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{action.name}</span>
        <span className="text-sm text-muted-foreground">{action.description}</span>
        {!action.availability.ok && (
          <span className="text-sm text-amber-700 dark:text-amber-300">Unavailable: {action.availability.reason}</span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <MethodBadge method={action.method} />
        <code className="text-xs text-muted-foreground">{action.path}</code>
        <KindBadge kind={action.kind} />
      </div>
    </div>
  );
  if (!action.availability.ok) {
    return (
      <div aria-disabled="true" className="opacity-60">
        {body}
      </div>
    );
  }
  return (
    <Link href={`/${providerId}/${action.id}`} className="block hover:bg-muted/50 focus-visible:bg-muted focus-visible:outline-none">
      {body}
    </Link>
  );
}
