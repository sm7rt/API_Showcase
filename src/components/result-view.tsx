"use client";

/** CORE-6.1–6.3, 6.5, 6.6: status line, table, JSON tree, request and error tabs. */
import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ERROR_TITLES } from "@/core/errors";
import type { ResultColumn, ResultLink } from "@/core/provider";
import { getAtPath, type ActionResult } from "@/core/result";
import { formatCents } from "@/lib/schema-form";
import type { ActionSummary } from "@/server/handlers/actions";
import { RequestPreview } from "./request-preview";

export interface LinkContext {
  providerId: string;
  links: ResultLink[];
}

/** CORE-6.6: the Get-action URL for an ID field, or undefined. */
export function linkFor(ctx: LinkContext, field: string, value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  const link = ctx.links.find((l) => l.field === field);
  if (!link) return undefined;
  return `/${ctx.providerId}/${link.actionId}?${new URLSearchParams({ [link.param]: value })}`;
}

export function ResultView({ result, action, providerId }: { result: ActionResult; action: ActionSummary; providerId: string }) {
  const ctx: LinkContext = { providerId, links: action.result?.links ?? [] };
  const hasTable = result.ok && Array.isArray(result.items) && !!action.result?.columns;
  const tabs = [hasTable && "table", result.ok && "json", !result.ok && "error", "request"].filter(Boolean) as string[];

  return (
    <section aria-label="Result" className="flex flex-col gap-3">
      <StatusLine result={result} />
      <Tabs defaultValue={tabs[0]} key={tabs.join()}>
        <TabsList>
          {hasTable && <TabsTrigger value="table">Table ({result.items?.length})</TabsTrigger>}
          {result.ok && <TabsTrigger value="json">JSON</TabsTrigger>}
          {!result.ok && <TabsTrigger value="error">Error</TabsTrigger>}
          <TabsTrigger value="request">Request</TabsTrigger>
        </TabsList>
        {hasTable && (
          <TabsContent value="table">
            <ResultTable items={result.items!} columns={action.result!.columns!} ctx={ctx} />
          </TabsContent>
        )}
        {result.ok && (
          <TabsContent value="json">
            <JsonPanel value={result.data} ctx={ctx} />
          </TabsContent>
        )}
        {!result.ok && result.error && (
          <TabsContent value="error" className="flex flex-col gap-3">
            <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
              <p className="font-medium text-destructive">{ERROR_TITLES[result.error.category]}</p>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {result.error.messages.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
            {result.error.raw !== undefined && result.error.raw !== null && (
              <>
                <h3 className="text-sm font-medium">Raw error body</h3>
                <JsonPanel value={result.error.raw} ctx={ctx} />
              </>
            )}
          </TabsContent>
        )}
        <TabsContent value="request">
          <RequestPreview request={result.request} />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function StatusLine({ result }: { result: ActionResult }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
      {result.ok ? (
        <Badge className="bg-emerald-600 text-white">Success</Badge>
      ) : (
        <Badge className="bg-red-600 text-white">Failed</Badge>
      )}
      <span>{result.status ? `HTTP ${result.status}` : "No response"}</span>
      <span className="text-muted-foreground">{result.durationMs} ms</span>
      {result.requestId && (
        <span className="text-muted-foreground">
          Request ID <code className="font-mono">{result.requestId}</code>
        </span>
      )}
    </div>
  );
}

const AMOUNT_KEY = /(^|_)amount$/;

function Cell({ item, column, ctx }: { item: unknown; column: ResultColumn; ctx: LinkContext }) {
  const value = getAtPath(item, column.key);
  const field = column.key.split(".").pop()!;
  const href = linkFor(ctx, field, value);
  if (href) {
    return (
      <Link href={href} className="font-mono text-xs text-primary underline-offset-4 hover:underline">
        {String(value)}
      </Link>
    );
  }
  if (value === null || value === undefined || value === "") return <span className="text-muted-foreground">—</span>;
  if (typeof value === "boolean") return <>{value ? "Yes" : "No"}</>;
  if (typeof value === "number" && AMOUNT_KEY.test(field)) {
    const currency = getAtPath(item, "currency");
    return (
      <span title={formatCents(value, typeof currency === "string" ? currency : "USD")}>
        {value} <span className="text-xs text-muted-foreground">{formatCents(value, typeof currency === "string" ? currency : "USD")}</span>
      </span>
    );
  }
  if (typeof value === "object") return <code className="text-xs">{JSON.stringify(value).slice(0, 60)}</code>;
  return <span className={field === "id" ? "font-mono text-xs" : undefined}>{String(value)}</span>;
}

function ResultTable({ items, columns, ctx }: { items: unknown[]; columns: ResultColumn[]; ctx: LinkContext }) {
  if (items.length === 0) return <p className="py-6 text-muted-foreground">No items on this page.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead key={c.key}>{c.label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item, i) => (
            <TableRow key={(getAtPath(item, "id") as string) ?? i}>
              {columns.map((c) => (
                <TableCell key={c.key}>
                  <Cell item={item} column={c} ctx={ctx} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function JsonPanel({ value, ctx }: { value: unknown; ctx: LinkContext }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative rounded-lg border bg-muted/30 p-3">
      <Button
        variant="outline"
        size="sm"
        className="absolute top-2 right-2"
        onClick={async () => {
          await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy JSON"}
      </Button>
      <div className="overflow-x-auto pr-28 font-mono text-xs leading-relaxed">
        <JsonNode value={value} ctx={ctx} depth={0} />
      </div>
    </div>
  );
}

/** A collapsible JSON tree; the first two levels start open. */
function JsonNode({ name, value, ctx, depth }: { name?: string; value: unknown; ctx: LinkContext; depth: number }) {
  const label = name !== undefined && <span className="text-sky-800 dark:text-sky-300">&quot;{name}&quot;: </span>;
  if (value !== null && typeof value === "object") {
    const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value);
    const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
    if (entries.length === 0) {
      return (
        <div>
          {label}
          {open}
          {close}
        </div>
      );
    }
    return (
      <details open={depth < 2} className="[&>summary]:cursor-pointer">
        <summary className="list-none marker:hidden">
          {label}
          {open} <span className="text-muted-foreground">{entries.length} {Array.isArray(value) ? "items" : "keys"}</span>
        </summary>
        <div className="border-l border-border pl-4">
          {entries.map(([k, v]) => (
            <JsonNode key={k} name={Array.isArray(value) ? undefined : k} value={v} ctx={ctx} depth={depth + 1} />
          ))}
        </div>
        <div>{close}</div>
      </details>
    );
  }
  const href = name !== undefined ? linkFor(ctx, name, value) : undefined;
  return (
    <div>
      {label}
      {href ? (
        <Link href={href} className="text-primary underline underline-offset-2">
          &quot;{String(value)}&quot;
        </Link>
      ) : (
        <Scalar value={value} />
      )}
    </div>
  );
}

function Scalar({ value }: { value: unknown }) {
  if (typeof value === "string") return <span className="text-emerald-800 dark:text-emerald-300">&quot;{value}&quot;</span>;
  if (value === null) return <span className="text-muted-foreground">null</span>;
  return <span className="text-amber-800 dark:text-amber-300">{String(value)}</span>;
}
