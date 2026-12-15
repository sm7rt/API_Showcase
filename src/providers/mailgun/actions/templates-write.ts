/** Changing domain and account templates (task M2.5). */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { atLeastOne, domain, jsonObject, jsonTexts, multiline, optionalText, text } from "../schemas";
import { destroy, write } from "./builders";

const template_name = text("Template name", "welcome");
const version_name = text("Version", "v1");
const headers = jsonObject('Headers stored with the template, e.g. {"Subject":"Welcome"}').optional();
const active = z.enum(["yes"]).optional().describe("Make this the active version");
const copyRequests = z
  .array(z.object({ account_id: z.string().min(1), name: z.string().min(1), domain: z.string().min(1).optional() }))
  .min(1)
  .describe('Copies to make, as a JSON list, e.g. [{"account_id":"123","name":"welcome-2","domain":"mg.example.com"}]. Without a domain it becomes an account template')
  .meta({ "x-widget": "json" });

interface TemplateSpec {
  id: string;
  base: string;
  noun: string;
  a: string;
  category: string;
  params: z.ZodRawShape;
}

/** Domain and account templates differ only in where they live. */
function templateWrites({ id, base, noun, a, category, params }: TemplateSpec): ActionDef[] {
  const one = `${base}/{template_name}`;
  const version = `${one}/versions/{version_name}`;
  return [
    write("POST", {
      id: `${id}.create`,
      name: `Create ${a} ${noun}`,
      description: "Store a template. With content, it also gets a first, active version.",
      category,
      path: base,
      ...(Object.keys(params).length > 0 ? { params } : {}),
      body: {
        name: template_name,
        description: optionalText("Description"),
        template: multiline("Content", "Content, usually HTML").optional(),
        tag: optionalText("Name of the first version; initial when left empty"),
        comment: optionalText("Comment on the first version"),
        headers,
        createdBy: optionalText("Who created it"),
      },
    }),
    write("PUT", {
      id: `${id}.update`,
      name: `Update ${a} ${noun}`,
      description: "Change a template's description. Change the content through its versions.",
      category,
      path: one,
      params: { ...params, template_name },
      body: { description: text("Description", "Sent after sign-up") },
    }),
    destroy("DELETE", {
      id: `${id}.delete`,
      name: `Delete ${a} ${noun}`,
      description: "Delete a template with all its versions.",
      category,
      path: one,
      params: { ...params, template_name },
    }),
    destroy("DELETE", {
      id: `${id}.clear`,
      name: `Delete all ${noun}s`,
      description: `Delete every ${noun} with all versions.`,
      category,
      path: base,
      ...(Object.keys(params).length > 0 ? { params } : {}),
    }),
    write("PUT", {
      id: `${id}.copy`,
      name: `Copy ${a} ${noun}`,
      description: "Copy a template to other names, domains or accounts.",
      category,
      path: `${one}/copy`,
      params: { ...params, template_name },
      body: { requests: copyRequests, source_versions: jsonTexts('Versions to copy as a JSON list, e.g. ["v1"]; all when left empty').optional() },
      as: "json",
    }),
    write("PUT", {
      id: `${id}.rename`,
      name: `Rename ${a} ${noun}`,
      description: "Give a template a new name. Emails that use the old name stop working.",
      category,
      path: `${one}/rename/{new_template_name}`,
      params: { ...params, template_name, new_template_name: text("New name", "welcome-2") },
    }),
    write("POST", {
      id: `${id}.versions.create`,
      name: `Create ${a} ${noun} version`,
      description: "Add a version. A template holds up to 40.",
      category,
      path: `${one}/versions`,
      params: { ...params, template_name },
      body: {
        template: multiline("Content", "Content, e.g. <p>Hello {{name}}</p>"),
        tag: version_name,
        comment: optionalText("Comment"),
        active,
        headers,
      },
    }),
    write("PUT", {
      id: `${id}.versions.update`,
      name: `Update ${a} ${noun} version`,
      description: "Change a version, or make it active. Fields left empty stay as they are.",
      category,
      path: version,
      params: { ...params, template_name, version_name },
      body: atLeastOne({ template: multiline("Content", "New content").optional(), comment: optionalText("Comment"), active, headers }),
    }),
    destroy("DELETE", {
      id: `${id}.versions.delete`,
      name: `Delete ${a} ${noun} version`,
      description: "Delete one version of a template.",
      category,
      path: version,
      params: { ...params, template_name, version_name },
    }),
    write("PUT", {
      id: `${id}.versions.copy`,
      name: `Copy ${a} ${noun} version`,
      description: "Copy a version to a new version of the same template.",
      category,
      path: `${version}/copy/{new_version_name}`,
      params: { ...params, template_name, version_name, new_version_name: text("New version", "v2") },
      query: { comment: optionalText("Comment on the new version") },
    }),
  ];
}

export const templateWriteActions: ActionDef[] = [
  ...templateWrites({
    id: "templates",
    base: "/v3/{domain_name}/templates",
    noun: "domain template",
    a: "a",
    category: "Domain templates",
    params: { domain_name: domain },
  }),
  ...templateWrites({
    id: "account_templates",
    base: "/v4/templates",
    noun: "account template",
    a: "an",
    category: "Account templates",
    params: {},
  }),
];
