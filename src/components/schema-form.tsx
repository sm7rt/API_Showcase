"use client";

/** CORE-5.1, 5.2: renders fields from FieldSpecs. Logic lives in src/lib/schema-form.ts. */
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useState } from "react";
import { MAX_FILE_BYTES, formatBytes, isFileValue, type FileValue } from "@/core/files";
import { formatCents, type FieldSpec, type FieldValue, type FormValues } from "@/lib/schema-form";
import { NativeSelect } from "./native-select";

interface SchemaFormProps {
  /** Prefix for ids and error keys: "path", "query" or "body". */
  section: string;
  fields: FieldSpec[];
  values: FormValues;
  errors: Record<string, string[]>;
  onChange(values: FormValues): void;
}

export function SchemaForm({ section, fields, values, errors, onChange }: SchemaFormProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((field) => (
        <Field
          key={field.name}
          path={`${section}.${field.name}`}
          field={field}
          value={values[field.name]}
          errors={errors}
          onChange={(value) => onChange({ ...values, [field.name]: value })}
        />
      ))}
    </div>
  );
}

interface FieldProps {
  path: string;
  field: FieldSpec;
  value: FieldValue;
  errors: Record<string, string[]>;
  onChange(value: FieldValue): void;
}

function Field({ path, field, value, errors, onChange }: FieldProps) {
  const id = `f-${path.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  const error = errors[path]?.join(", ");
  const describedBy = [field.description || field.unit ? `${id}-help` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  const wide = ["object", "json", "keyvalue", "file", "multiline"].includes(field.kind);
  const common = { id, "aria-describedby": describedBy, "aria-invalid": !!error, "aria-required": field.required };

  if (field.kind === "object") {
    return (
      <fieldset className="col-span-full flex flex-col gap-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">
          {field.label}
          {field.required && <Required />}
        </legend>
        {field.description && <p className="text-sm text-muted-foreground">{field.description}</p>}
        <SchemaForm
          section={path}
          fields={field.fields ?? []}
          values={(value as FormValues) ?? {}}
          errors={errors}
          onChange={(v) => onChange(v)}
        />
      </fieldset>
    );
  }

  let control;
  switch (field.kind) {
    case "enum":
      control = (
        <NativeSelect {...common} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
          {!field.required && <option value="">Any</option>}
          {field.enumValues?.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </NativeSelect>
      );
      break;
    case "boolean":
      control = field.required ? (
        <input
          {...common}
          type="checkbox"
          className="size-4"
          checked={value === true || value === "true"}
          onChange={(e) => onChange(e.target.checked)}
        />
      ) : (
        <NativeSelect {...common} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Any</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </NativeSelect>
      );
      break;
    case "integer":
    case "number":
      control = (
        <Input
          {...common}
          type="number"
          inputMode={field.kind === "integer" ? "numeric" : "decimal"}
          step={field.kind === "integer" ? 1 : "any"}
          min={field.minimum}
          max={field.maximum}
          placeholder={field.default !== undefined ? String(field.default) : undefined}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case "datetime":
      control = (
        <Input {...common} type="datetime-local" step={1} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} />
      );
      break;
    case "file":
      control = <FilePicker common={common} value={isFileValue(value) ? value : undefined} onChange={onChange} />;
      break;
    case "keyvalue":
      control = <KeyValueEditor id={id} value={(value as { key: string; value: string }[]) ?? []} onChange={onChange} />;
      break;
    case "multiline":
      control = (
        <Textarea
          {...common}
          spellCheck={false}
          className="min-h-32 resize-y font-mono"
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case "json":
      control = (
        <Textarea
          {...common}
          className="min-h-24 font-mono text-xs"
          placeholder="JSON"
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    default:
      control = (
        <Input
          {...common}
          spellCheck={false}
          className="font-mono"
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }

  const cents = field.unit === "cents" ? formatCents(value) : undefined;
  return (
    <div className={`flex flex-col gap-1.5 ${wide ? "col-span-full" : ""}`}>
      <Label htmlFor={id}>
        {field.label}
        {field.required && <Required />}
      </Label>
      {control}
      {(field.description || field.unit) && (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {field.description}
          {cents && <> · {cents}</>}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Required() {
  return (
    <>
      <span aria-hidden="true" className="text-destructive">
        {" "}
        *
      </span>
      <span className="sr-only"> (required)</span>
    </>
  );
}

/** CORE-5.9: reads the picked file into { name, type, size, data } (base64). */
function FilePicker({
  common,
  value,
  onChange,
}: {
  common: { id: string; "aria-describedby"?: string; "aria-invalid": boolean; "aria-required": boolean };
  value: FileValue | undefined;
  onChange(value: FileValue | undefined): void;
}) {
  const [problem, setProblem] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    setProblem(null);
    if (!file) return onChange(undefined);
    if (file.size > MAX_FILE_BYTES) {
      setProblem(`${file.name} is ${formatBytes(file.size)}; files can be at most 10 MB.`);
      return onChange(undefined);
    }
    onChange({ name: file.name, type: file.type, size: file.size, data: await toBase64(file) });
  }

  return (
    <div className="flex flex-col gap-1">
      <Input {...common} type="file" onChange={(e) => pick(e.target.files?.[0])} />
      {value && (
        <p className="text-xs text-muted-foreground">
          {value.name} · {formatBytes(value.size)}
          {value.type && ` · ${value.type}`}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function KeyValueEditor({
  id,
  value,
  onChange,
}: {
  id: string;
  value: { key: string; value: string }[];
  onChange(value: { key: string; value: string }[]): void;
}) {
  const update = (i: number, patch: Partial<{ key: string; value: string }>) =>
    onChange(value.map((pair, j) => (j === i ? { ...pair, ...patch } : pair)));
  return (
    <div id={id} className="flex flex-col gap-2">
      {value.map((pair, i) => (
        <div key={i} className="flex gap-2">
          <Input aria-label={`Key ${i + 1}`} placeholder="key" value={pair.key} onChange={(e) => update(i, { key: e.target.value })} />
          <Input aria-label={`Value ${i + 1}`} placeholder="value" value={pair.value} onChange={(e) => update(i, { value: e.target.value })} />
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove pair ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <X />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onChange([...value, { key: "", value: "" }])}>
        <Plus /> Add pair
      </Button>
    </div>
  );
}
