import { describe, expect, it } from "vitest";
import { z } from "zod";
import { finixActions } from "@/providers/finix/actions";
import {
  InputError,
  fieldsOf,
  formatCents,
  initialValues,
  labelFor,
  toInput,
  validate,
  type JsonSchema,
} from "./schema-form";

const json = (schema: z.ZodType) => z.toJSONSchema(schema, { io: "input" }) as JsonSchema;

const sample = json(
  z.object({
    name: z.string().min(1).describe("Name"),
    limit: z.number().int().min(1).max(100).default(20),
    price: z.number().int().meta({ "x-unit": "cents" }).optional(),
    ratio: z.number().optional(),
    active: z.boolean().optional(),
    state: z.enum(["A", "B"]).optional(),
    "created_at.gte": z.iso.datetime({ offset: true }).optional(),
    tags: z.record(z.string(), z.string()).optional(),
    address: z.object({ city: z.string().optional(), deep: z.object({ x: z.object({ y: z.string() }) }).optional() }).optional(),
    either: z.union([z.string(), z.number()]).optional(),
  }),
);

describe("fieldsOf", () => {
  it("CORE-5.1 CORE-5.2 maps every supported type to a field kind", () => {
    const kinds = Object.fromEntries(fieldsOf(sample).map((f) => [f.name, f.kind]));
    expect(kinds).toEqual({
      name: "text",
      limit: "integer",
      price: "integer",
      ratio: "number",
      active: "boolean",
      state: "enum",
      "created_at.gte": "datetime",
      tags: "keyvalue",
      address: "object",
      either: "json",
    });
  });

  it("CORE-5.1 carries required markers, defaults, limits, help text, choices and units", () => {
    const byName = Object.fromEntries(fieldsOf(sample).map((f) => [f.name, f]));
    expect(byName.name).toMatchObject({ required: true, description: "Name", label: "Name" });
    expect(byName.limit).toMatchObject({ required: false, default: 20, minimum: 1, maximum: 100 });
    expect(byName.price.unit).toBe("cents");
    expect(byName.state.enumValues).toEqual(["A", "B"]);
  });

  it("nests objects two levels deep, then falls back to JSON", () => {
    const address = fieldsOf(sample).find((f) => f.name === "address")!;
    expect(address.fields?.map((f) => [f.name, f.kind])).toEqual([
      ["city", "text"],
      ["deep", "object"],
    ]);
    expect(address.fields?.[1].fields?.[0].kind).toBe("json");
  });

  it("CORE-5.1 FINIX-7.3 gives every Finix field a form control; JSON editors only where the schema asks", () => {
    const accidental: string[] = [];
    const walk = (id: string, schema: JsonSchema, prefix = "") => {
      const fields = fieldsOf(schema);
      for (const f of fields) {
        const prop = schema.properties![f.name];
        const intended = prop["x-widget"] === "json" || !!prop.oneOf || !!prop.anyOf;
        if (f.kind === "json" && !intended) accidental.push(`${id} ${prefix}${f.name}`);
        if (f.kind === "object") walk(id, prop, `${prefix}${f.name}.`);
      }
    };
    for (const action of finixActions) {
      for (const schema of Object.values(action.params)) walk(action.id, json(schema));
    }
    expect(accidental).toEqual([]);
  });
});

describe("file fields", () => {
  it("CORE-5.9 maps x-widget: file to a file field and passes the picked file through", () => {
    const [field] = fieldsOf({
      type: "object",
      properties: { file: { type: "object", "x-widget": "file", properties: { name: { type: "string" } } } },
      required: ["file"],
    });
    expect(field).toMatchObject({ name: "file", kind: "file", required: true });
    const picked = { name: "a.txt", type: "text/plain", size: 3, data: "YWJj" };
    expect(toInput([field], { file: picked })).toEqual({ file: picked });
    expect(toInput([field], { file: undefined })).toEqual({});
  });
});

describe("labelFor", () => {
  it("humanizes keys", () => {
    expect(labelFor("merchant_id")).toBe("Merchant ID");
    expect(labelFor("created_at.gte")).toBe("Created at (from)");
    expect(labelFor("created_at.lte")).toBe("Created at (to)");
    expect(labelFor("is_void")).toBe("Is void");
    expect(labelFor("url")).toBe("URL");
    expect(labelFor("line1")).toBe("Line 1");
  });
});

describe("field labels", () => {
  const schema = json(z.object({ "o:testmode": z.enum(["yes"]).meta({ title: "Test mode" }), "o:tag": z.string().optional() }));

  it("CORE-5.13 uses the schema's title, else the parameter's name", () => {
    expect(fieldsOf(schema).map((f) => f.label)).toEqual(["Test mode", "O:tag"]);
  });

  it("CORE-5.13 keeps the parameter's name in the request and in error keys", () => {
    expect(toInput(fieldsOf(schema), { "o:testmode": "yes" })).toEqual({ "o:testmode": "yes" });
    expect(Object.keys(validate(schema, {}, "body"))).toEqual(["body.o:testmode"]);
  });
});

describe("initialValues and toInput", () => {
  const fields = fieldsOf(sample);

  it("starts from defaults and prefilled values", () => {
    const values = initialValues(fields, { name: "TR1" });
    expect(values).toMatchObject({ name: "TR1", limit: "20", tags: [], address: { city: undefined } });
  });

  it("CORE-5.1 prefills x-generate: uuid fields with a new UUID each time", () => {
    const generated = fieldsOf({ type: "object", properties: { idempotency_id: { type: "string", "x-generate": "uuid" } } });
    expect(generated[0].generate).toBe("uuid");
    const first = initialValues(generated).idempotency_id;
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(initialValues(generated).idempotency_id).not.toBe(first);
    expect(initialValues(generated, { idempotency_id: "mine" }).idempotency_id).toBe("mine");
  });

  it("CORE-5.2 converts edited values to typed input and drops empty optional fields", () => {
    const values = {
      ...initialValues(fields),
      name: " Ada ",
      price: "1050",
      active: "false",
      state: "",
      "created_at.gte": "2026-12-01T10:00",
      tags: [
        { key: "order", value: "42" },
        { key: " ", value: "ignored" },
      ],
      address: { city: "Paris", deep: {} },
      either: "3",
    };
    const input = toInput(fields, values);
    expect(input).toEqual({
      name: "Ada",
      limit: 20,
      price: 1050,
      active: false,
      "created_at.gte": new Date("2026-12-01T10:00").toISOString(),
      tags: { order: "42" },
      address: { city: "Paris" },
      either: 3,
    });
  });

  it("reports text that cannot be parsed, naming the field", () => {
    expect(() => toInput(fields, { limit: "ten" })).toThrow(InputError);
    try {
      toInput(fields, { either: "{bad" });
    } catch (error) {
      expect((error as InputError).field).toBe("either");
    }
  });
});

describe("multi-line text", () => {
  const schema = json(z.object({ text: z.string().optional().meta({ "x-widget": "multiline" }) }));
  const fields = fieldsOf(schema);

  it("CORE-5.12 maps x-widget: multiline to its own field kind", () => {
    expect(fields).toMatchObject([{ name: "text", kind: "multiline", required: false }]);
  });

  it("CORE-5.12 keeps the text as typed and leaves out a blank one", () => {
    expect(toInput(fields, { text: "  Hi Jo,\n\n\tBye \n" })).toEqual({ text: "  Hi Jo,\n\n\tBye \n" });
    expect(toInput(fields, { text: " \n\t " })).toEqual({});
  });
});

describe("validate", () => {
  it("CORE-5.3 returns field errors keyed like the server's", () => {
    expect(validate(sample, { name: "x", limit: 500 }, "query")).toEqual({ "query.limit": ["must be <= 100"] });
    expect(Object.keys(validate(sample, {}, "body"))).toEqual(["body.name"]);
    expect(validate(sample, { name: "x" }, "query")).toEqual({});
  });

  it("CORE-5.3 checks date-time format", () => {
    expect(Object.keys(validate(sample, { name: "x", "created_at.gte": "yesterday" }, "query"))).toEqual([
      "query.created_at.gte",
    ]);
  });
});

describe("formatCents", () => {
  it("FINIX-3.5 shows cents in major units", () => {
    expect(formatCents(1050)).toBe("$10.50");
    expect(formatCents("99", "USD")).toBe("$0.99");
    expect(formatCents("")).toBeUndefined();
    expect(formatCents("abc")).toBeUndefined();
  });
});
