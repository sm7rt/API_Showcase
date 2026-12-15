"use client";

/**
 * CORE-5 and CORE-6: fill in an action's inputs, preview the request, run it,
 * see the result and page through lists.
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { buildRequest } from "@/core/build-request";
import type { ActionInput, Cursor } from "@/core/provider";
import type { ActionResult } from "@/core/result";
import { api } from "@/lib/api";
import {
  InputError,
  fieldsOf,
  initialValues,
  toInput,
  validate,
  type FieldSpec,
  type FormValues,
  type JsonSchema,
} from "@/lib/schema-form";
import type { ActionSummary } from "@/server/handlers/actions";
import { KindBadge, MethodBadge } from "./badges";
import { ConfirmDialog, needsConfirmation } from "./confirm-dialog";
import { RequestPreview } from "./request-preview";
import { ResultView } from "./result-view";
import { SchemaForm } from "./schema-form";
import { useSession } from "./session-context";

const SECTIONS = ["path", "query", "body"] as const;
type Section = (typeof SECTIONS)[number];
const SECTION_TITLE: Record<Section, string> = { path: "Path", query: "Query", body: "Body" };

type Values = Partial<Record<Section, FormValues>>;
type Errors = Record<string, string[]>;

/** Converts all sections; returns the input or the field errors (CORE-5.3). */
export function collectInput(
  action: ActionSummary,
  fields: Partial<Record<Section, FieldSpec[]>>,
  values: Values,
): { ok: true; input: ActionInput } | { ok: false; errors: Errors } {
  const input: ActionInput = {};
  const errors: Errors = {};
  for (const section of SECTIONS) {
    const schema = action.params[section] as JsonSchema | undefined;
    if (!schema) continue;
    try {
      const typed = toInput(fields[section] ?? [], values[section] ?? {});
      Object.assign(errors, validate(schema, typed, section));
      if (section === "body") input.body = typed;
      else input[section] = typed;
    } catch (error) {
      if (!(error instanceof InputError)) throw error;
      errors[`${section}.${error.field}`] = [error.message];
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, input };
}

export function ActionRunner({ actionId }: { actionId: string }) {
  const { provider, info, actions, handleApiError, recordRun } = useSession();
  const action = actions.find((a) => a.id === actionId);
  if (!action) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Unknown action</AlertTitle>
        <AlertDescription>
          {provider.name} has no action &quot;{actionId}&quot;. <Link href={`/${provider.id}`}>Back to actions</Link>
        </AlertDescription>
      </Alert>
    );
  }
  const env = provider.environments.find((e) => e.id === info.environment) ?? {
    id: info.environment,
    label: info.environment,
    production: false,
  };
  return (
    <Runner
      key={action.id}
      action={action}
      providerId={provider.id}
      environment={env}
      handleApiError={handleApiError}
      recordRun={recordRun}
    />
  );
}

function Runner({
  action,
  providerId,
  environment,
  handleApiError,
  recordRun,
}: {
  action: ActionSummary;
  providerId: string;
  environment: { id: string; label: string; production: boolean };
  handleApiError: ReturnType<typeof useSession>["handleApiError"];
  recordRun: ReturnType<typeof useSession>["recordRun"];
}) {
  const searchParams = useSearchParams();
  const fields = useMemo(
    () => Object.fromEntries(SECTIONS.map((s) => [s, fieldsOf(action.params[s] as JsonSchema | undefined)])) as Record<Section, FieldSpec[]>,
    [action],
  );
  // CORE-6.6: ID links open this page with ?<param>=<id>.
  const [values, setValues] = useState<Values>(() => {
    const prefill = Object.fromEntries(searchParams.entries());
    return Object.fromEntries(SECTIONS.map((s) => [s, initialValues(fields[s], prefill)]));
  });
  const [errors, setErrors] = useState<Errors>({});
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  /** CORE-6.4: cursors of the pages visited; the last one is the current page. */
  const [pages, setPages] = useState<(Cursor | undefined)[]>([]);
  /** CORE-5.5: the request waiting for the user's confirmation. */
  const [confirming, setConfirming] = useState(false);

  const collected = useMemo(() => collectInput(action, fields, values), [action, fields, values]);
  const preview = useMemo(() => {
    if (!collected.ok) return undefined;
    try {
      return buildRequest(action, collected.input);
    } catch {
      return undefined;
    }
  }, [action, collected]);

  const canRun = action.availability.ok;

  async function run(cursor: Cursor | undefined, nextPages: (Cursor | undefined)[]) {
    if (running) return; // CORE-5.7
    if (!collected.ok) {
      setErrors(collected.errors);
      return;
    }
    setErrors({});
    setFailure(null);
    setRunning(true);
    const res = await api.execute(providerId, action.id, collected.input, cursor);
    setRunning(false);
    if (res.ok) {
      setResult(res.data);
      setPages(nextPages);
      recordRun({ actionId: action.id, actionName: action.name, result: res.data });
      return;
    }
    if (handleApiError(res.error)) return;
    if (res.error.fields) setErrors(res.error.fields);
    // Errors about a whole section (e.g. "change at least one field") belong to no field.
    const general = SECTIONS.flatMap((section) => res.error.fields?.[section] ?? []);
    setFailure([res.error.message, ...general].join(" "));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (running) return;
    if (!collected.ok) {
      setErrors(collected.errors);
      return;
    }
    if (needsConfirmation(action.kind) && preview) {
      setConfirming(true);
      return;
    }
    run(undefined, [undefined]);
  }

  const current = pages.length - 1;
  const paged = action.result?.pagination === "cursor" && result?.ok;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href={`/${providerId}`} className="text-sm text-muted-foreground hover:text-foreground">
          ← All actions
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{action.name}</h1>
          <KindBadge kind={action.kind} />
        </div>
        <p className="text-muted-foreground">{action.description}</p>
        <div className="flex items-center gap-2">
          <MethodBadge method={action.method} />
          <code className="text-sm text-muted-foreground">{action.path}</code>
        </div>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        {SECTIONS.filter((s) => fields[s].length > 0).map((section) => (
          <fieldset key={section} className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
              {SECTION_TITLE[section]} parameters
            </legend>
            <SchemaForm
              section={section}
              fields={fields[section]}
              values={values[section] ?? {}}
              errors={errors}
              onChange={(v) => setValues((all) => ({ ...all, [section]: v }))}
            />
          </fieldset>
        ))}
        {SECTIONS.every((s) => fields[s].length === 0) && <p className="text-sm text-muted-foreground">This action takes no inputs.</p>}

        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Request preview</h2>
          {preview ? (
            <RequestPreview request={preview} />
          ) : (
            <p className="text-sm text-muted-foreground">Fill in the required fields to see the request.</p>
          )}
        </div>

        {!canRun && (
          <Alert>
            <AlertDescription>Unavailable: {!action.availability.ok && action.availability.reason}</AlertDescription>
          </Alert>
        )}
        {failure && (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" disabled={running || !canRun} className="self-start">
          {running ? "Running…" : "Run"}
        </Button>
      </form>

      {preview && (
        <ConfirmDialog
          open={confirming}
          actionName={action.name}
          kind={action.kind}
          request={preview}
          environment={environment}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            run(undefined, [undefined]);
          }}
        />
      )}

      {result && (
        <div className="flex flex-col gap-3" aria-busy={running}>
          <ResultView result={result} action={action} providerId={providerId} />
          {paged && (current > 0 || result.cursor?.next) && (
            <nav aria-label="Pages" className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                disabled={running || current === 0}
                onClick={() => run(pages[current - 1], pages.slice(0, -1))}
              >
                ← Previous page
              </Button>
              <span className="text-sm text-muted-foreground">Page {current + 1}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={running || !result.cursor?.next}
                onClick={() => {
                  const next = { after: result.cursor!.next! };
                  run(next, [...pages, next]);
                }}
              >
                Next page →
              </Button>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
