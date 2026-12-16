"use client";

/** CORE-6.1–6.3, 6.5, 6.6, 6.8: status line, file, table, JSON tree, request and error tabs. */
import { Check, Copy, Download } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ERROR_TITLES } from "@/core/errors";
import { formatBytes, type FileValue } from "@/core/files";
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
  const hasFile = result.ok && !!result.file;
  const hasJson = result.ok && !hasFile;
  const tabs = [hasFile && "file", hasTable && "table", hasJson && "json", !result.ok && "error", "request"].filter(
    Boolean,
  ) as string[];

  return (
    <section aria-label="Result" className="flex flex-col gap-3">
      <StatusLine result={result} />
      <Tabs defaultValue={tabs[0]} key={tabs.join()}>
        <TabsList>
          {hasFile && <TabsTrigger value="file">File</TabsTrigger>}
          {hasTable && <TabsTrigger value="table">Table ({result.items?.length})</TabsTrigger>}
          {hasJson && <TabsTrigger value="json">JSON</TabsTrigger>}
          {!result.ok && <TabsTrigger value="error">Error</TabsTrigger>}
          <TabsTrigger value="request">Request</TabsTrigger>
        </TabsList>
        {hasTable && (
          <TabsContent value="table">
            <ResultTable items={result.items!} columns={action.result!.columns!} ctx={ctx} />
          </TabsContent>
        )}
        {hasFile && (
          <TabsContent value="file">
            <FilePanel file={result.file!} />
          </TabsContent>
        )}
        {hasJson && (
          <TabsContent value="json">
            {/* GraphQL wraps a record in { data: { <operation>: … } }, and a mutation in one more object, next to its errors. */}
            <JsonPanel value={result.data} ctx={ctx} openLevels={!action.graphql ? 2 : action.kind === "read" ? 3 : 4} />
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

/** CORE-6.8: what came back, with a Save button while the bytes are still here. */
function FilePanel({ file }: { file: FileValue }) {
  function save() {
    const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: file.type || "application/octet-stream" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border p-4">
      <div className="flex flex-col">
        <span className="font-medium">{file.name}</span>
        <span className="text-sm text-muted-foreground">
          {file.type || "unknown type"} · {formatBytes(file.size)}
        </span>
      </div>
      {file.data ? (
        <Button onClick={save}>
          <Download /> Save
        </Button>
      ) : (
        <span className="text-sm text-muted-foreground">History keeps no file contents. Run the action again to save it.</span>
      )}
    </div>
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

function JsonPanel({ value, ctx, openLevels = 2 }: { value: unknown; ctx: LinkContext; openLevels?: number }) {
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
        <JsonNode value={value} ctx={ctx} openLevels={openLevels} />
      </div>
    </div>
  );
}

/** A collapsible JSON tree; the first `openLevels` levels start open. */
function JsonNode({ name, value, ctx, openLevels }: { name?: string; value: unknown; ctx: LinkContext; openLevels: number }) {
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
      <details open={openLevels > 0} className="[&>summary]:cursor-pointer">
        <summary className="list-none marker:hidden">
          {label}
          {open} <span className="text-muted-foreground">{entries.length} {Array.isArray(value) ? "items" : "keys"}</span>
        </summary>
        <div className="border-l border-border pl-4">
          {entries.map(([k, v]) => (
            <JsonNode key={k} name={Array.isArray(value) ? undefined : k} value={v} ctx={ctx} openLevels={openLevels - 1} />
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
