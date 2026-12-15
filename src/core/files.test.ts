import { describe, expect, it } from "vitest";
import { MAX_FILE_BYTES, fileSchema, formatBytes, isFileValue, withoutFileData } from "./files";

const file = { name: "receipt.pdf", type: "application/pdf", size: 3, data: "AQID" };

describe("fileSchema", () => {
  it("CORE-5.9 accepts a base64 file and rejects empty, oversized or non-base64 ones", () => {
    const schema = fileSchema();
    expect(schema.safeParse(file).success).toBe(true);
    const issues = (v: unknown) => schema.safeParse(v).error?.issues.map((i) => i.message) ?? [];
    expect(issues({ ...file, size: 0 })).toEqual(["The file is empty"]);
    expect(issues({ ...file, size: MAX_FILE_BYTES + 1 })).toEqual(["Files can be at most 10 MB"]);
    expect(schema.safeParse({ ...file, data: "not base64!" }).success).toBe(false);
  });

  it("CORE-5.9 marks the field for the file picker", () => {
    expect(fileSchema().meta()).toMatchObject({ "x-widget": "file" });
  });
});

describe("withoutFileData", () => {
  it("CORE-5.9 keeps name, type and size of files at any depth, and nothing else changes", () => {
    expect(withoutFileData({ file, note: "x", list: [file] })).toEqual({
      file: { name: "receipt.pdf", type: "application/pdf", size: 3 },
      note: "x",
      list: [{ name: "receipt.pdf", type: "application/pdf", size: 3 }],
    });
    expect(withoutFileData("text")).toBe("text");
  });
});

describe("helpers", () => {
  it("recognises file values and formats sizes", () => {
    expect(isFileValue(file)).toBe(true);
    expect(isFileValue({ name: "x" })).toBe(false);
    expect([formatBytes(12), formatBytes(2048), formatBytes(1.5 * 1024 * 1024)]).toEqual(["12 B", "2 KB", "1.5 MB"]);
  });
});
