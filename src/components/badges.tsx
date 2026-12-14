/** Kind, method and environment badges. Text carries the meaning, not colour alone (NFR-3). */
import type { ActionKind, HttpMethod } from "@/core/provider";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<ActionKind, string> = { read: "Read", write: "Write", destructive: "Destructive" };
const KIND_CLASS: Record<ActionKind, string> = {
  read: "border-emerald-600/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  write: "border-amber-600/30 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  destructive: "border-red-600/30 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
};

export function KindBadge({ kind }: { kind: ActionKind }) {
  return (
    <Badge variant="outline" className={cn("font-medium", KIND_CLASS[kind])}>
      {KIND_LABEL[kind]}
    </Badge>
  );
}

export function MethodBadge({ method }: { method: HttpMethod }) {
  return (
    <Badge variant="secondary" className="font-mono text-[0.7rem]">
      {method}
    </Badge>
  );
}

export function EnvironmentBadge({ label, production }: { label: string; production: boolean }) {
  return production ? (
    <Badge className="bg-red-600 font-semibold tracking-wide text-white uppercase">LIVE · {label}</Badge>
  ) : (
    <Badge variant="outline">{label}</Badge>
  );
}
