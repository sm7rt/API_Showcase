"use client";

/**
 * CORE-6.7: the last runs of this session, newest first. Pick one to see its
 * result again. Lives in memory only (see SessionGate).
 */
import { useState, type MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ResultView } from "./result-view";
import { HISTORY_SIZE, useSession, type HistoryEntry } from "./session-context";

const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function HistoryDrawer() {
  const { provider, actions, history } = useSession();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = history.find((h) => h.id === selectedId) ?? history[0];
  const action = selected && actions.find((a) => a.id === selected.actionId);

  // An ID link in the result navigates to another action: close the drawer.
  function closeOnLink(event: MouseEvent) {
    if ((event.target as HTMLElement).closest("a")) setOpen(false);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSelectedId(null);
      }}
    >
      <SheetTrigger render={<Button variant="outline" size="sm" />}>History ({history.length})</SheetTrigger>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Run history</SheetTitle>
          <SheetDescription>
            The last {HISTORY_SIZE} runs of this session. Kept only in this tab: reloading the page or disconnecting clears it.
          </SheetDescription>
        </SheetHeader>
        {history.length === 0 ? (
          <p className="px-4 text-muted-foreground">No runs yet.</p>
        ) : (
          <div className="flex flex-col gap-4 px-4 pb-4">
            <ol aria-label="Runs" className="flex flex-col divide-y rounded-lg border">
              {history.map((entry) => (
                <li key={entry.id}>
                  <HistoryRow entry={entry} current={entry === selected} onSelect={() => setSelectedId(entry.id)} />
                </li>
              ))}
            </ol>
            {selected && action && (
              <div onClickCapture={closeOnLink}>
                <ResultView key={selected.id} result={selected.result} action={action} providerId={provider.id} />
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function HistoryRow({ entry, current, onSelect }: { entry: HistoryEntry; current: boolean; onSelect(): void }) {
  const { result } = entry;
  return (
    <button
      type="button"
      aria-current={current || undefined}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/50 focus-visible:bg-muted focus-visible:outline-none",
        current && "bg-muted",
      )}
    >
      <span
        className={cn(
          "w-12 shrink-0 font-mono text-xs font-semibold",
          result.ok ? "text-green-700 dark:text-green-400" : "text-destructive",
        )}
      >
        {result.status || "—"}
      </span>
      <span className="flex-1 truncate font-medium">{entry.actionName}</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {result.durationMs} ms · {time.format(entry.at)}
      </span>
    </button>
  );
}
