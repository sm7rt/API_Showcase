/** CORE-5.4: what will be (or was) sent. Never shows credentials: they are added server-side. */
import { withoutFileData } from "@/core/files";
import type { ProviderRequest } from "@/core/provider";
import { MethodBadge } from "./badges";

const ENCODING_LABEL = {
  multipart: "multipart/form-data",
  form: "application/x-www-form-urlencoded",
} satisfies Record<NonNullable<ProviderRequest["encoding"]>, string>;

export function queryString(query: ProviderRequest["query"]): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) for (const item of [value].flat()) params.append(key, item);
  const text = params.toString();
  return text ? `?${decodeURIComponent(text)}` : "";
}

export function RequestPreview({ request }: { request: ProviderRequest }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <MethodBadge method={request.method} />
        <code className="font-mono text-sm break-all">
          {request.path}
          {queryString(request.query)}
        </code>
        {request.encoding && <span className="text-xs text-muted-foreground">{ENCODING_LABEL[request.encoding]}</span>}
      </div>
      {request.body !== undefined && (
        <pre className="overflow-x-auto font-mono text-xs">{JSON.stringify(withoutFileData(request.body), null, 2)}</pre>
      )}
    </div>
  );
}
