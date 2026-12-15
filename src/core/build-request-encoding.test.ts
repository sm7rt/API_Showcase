import { describe, expect, it } from "vitest";
import { BuildRequestError, buildRequest } from "./build-request";

const action = { method: "POST" as const, path: "/things/{id}", params: { body: {} } };

describe("buildRequest encodings and path values", () => {
  it("CORE-5.11 marks a form-encoded body", () => {
    const request = buildRequest({ ...action, bodyEncoding: "form" }, { path: { id: "a" }, body: { x: 1 } });
    expect(request).toMatchObject({ encoding: "form", body: { x: 1 } });
  });

  it("CORE-5.11 leaves JSON bodies and missing bodies unmarked", () => {
    expect(buildRequest({ ...action, bodyEncoding: "json" }, { path: { id: "a" }, body: {} })).not.toHaveProperty("encoding");
    expect(buildRequest({ ...action, params: {}, bodyEncoding: "form" }, { path: { id: "a" } })).not.toHaveProperty("encoding");
  });

  it.each([".", ".."])("CORE-5.3 refuses %j as a path value, which would change the endpoint", (id) => {
    expect(() => buildRequest(action, { path: { id } })).toThrow(BuildRequestError);
  });

  it("CORE-5.4 still accepts values that contain dots", () => {
    expect(buildRequest(action, { path: { id: "mg.example.com" }, body: {} }).path).toBe("/things/mg.example.com");
    expect(buildRequest(action, { path: { id: "..." }, body: {} }).path).toBe("/things/...");
  });
});
