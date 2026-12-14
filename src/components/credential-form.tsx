"use client";

/** CORE-2.1–2.5: credential form built from the provider's declared fields. */
import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ERROR_TITLES, type NormalizedError } from "@/core/errors";
import { api } from "@/lib/api";
import type { ProviderSummary } from "@/server/handlers/providers";
import { NativeSelect } from "./native-select";

type Failure = { title: string; messages: string[] };

export function CredentialForm({ provider }: { provider: ProviderSummary }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(provider.credentialFields.map((f) => [f.name, f.options?.[0]?.value ?? ""])),
  );
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);

  const set = (name: string, value: string) => setValues((v) => ({ ...v, [name]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    // CORE-2.3: local checks first.
    const missing = Object.fromEntries(
      provider.credentialFields.filter((f) => f.required && !values[f.name]?.trim()).map((f) => [f.name, `${f.label} is required`]),
    );
    setFieldErrors(missing);
    if (Object.keys(missing).length > 0) return;

    setPending(true);
    const result = await api.connect(provider.id, values);
    setPending(false);
    if (result.ok) {
      const warning = result.data.warning ? `?warning=${encodeURIComponent(result.data.warning)}` : "";
      router.push(`/${provider.id}${warning}`);
      return;
    }
    // CORE-2.5: keep non-secret values, clear secrets, say why.
    setValues((v) =>
      Object.fromEntries(Object.entries(v).map(([k, val]) => [k, provider.credentialFields.find((f) => f.name === k)?.type === "secret" ? "" : val])),
    );
    const detail = result.error.detail as NormalizedError | undefined;
    if (result.error.fields) {
      setFieldErrors(
        Object.fromEntries(Object.entries(result.error.fields).map(([k, m]) => [k.replace(/^credentials\./, ""), m.join(", ")])),
      );
    }
    setFailure({
      title: detail ? ERROR_TITLES[detail.category] : "Could not connect",
      messages: detail?.messages.length ? detail.messages : [result.error.message],
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      {provider.credentialFields.map((field) => {
        const id = `cred-${field.name}`;
        const error = fieldErrors[field.name];
        const describedBy = [field.help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
        return (
          <div key={field.name} className="flex flex-col gap-1.5">
            <Label htmlFor={id}>
              {field.label}
              {field.required && <span aria-hidden="true"> *</span>}
            </Label>
            {field.type === "select" ? (
              <NativeSelect
                id={id}
                value={values[field.name]}
                onChange={(e) => set(field.name, e.target.value)}
                aria-describedby={describedBy}
                aria-invalid={!!error}
              >
                {field.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <div className="relative">
                <Input
                  id={id}
                  type={field.type === "secret" && !revealed[field.name] ? "password" : "text"}
                  autoComplete={field.type === "secret" ? "off" : "username"}
                  spellCheck={false}
                  value={values[field.name]}
                  onChange={(e) => set(field.name, e.target.value)}
                  required={field.required}
                  aria-describedby={describedBy}
                  aria-invalid={!!error}
                  className={field.type === "secret" ? "pr-10 font-mono" : "font-mono"}
                />
                {field.type === "secret" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute top-0.5 right-0.5"
                    aria-label={revealed[field.name] ? `Hide ${field.label}` : `Show ${field.label}`}
                    aria-pressed={!!revealed[field.name]}
                    onClick={() => setRevealed((r) => ({ ...r, [field.name]: !r[field.name] }))}
                  >
                    {revealed[field.name] ? <EyeOff /> : <Eye />}
                  </Button>
                )}
              </div>
            )}
            {field.help && (
              <p id={`${id}-help`} className="text-sm text-muted-foreground">
                {field.help}
              </p>
            )}
            {error && (
              <p id={`${id}-error`} className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        );
      })}

      {failure && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{failure.title}</AlertTitle>
          <AlertDescription>
            {failure.messages.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Checking credentials…" : "Connect"}
      </Button>
    </form>
  );
}
