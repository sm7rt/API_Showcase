import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: process.cwd() });

async function lint(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((m) => m.ruleId);
}

describe("lint rules", () => {
  it("NFR-5 bans console.* in src/server", async () => {
    expect(await lint("console.log('x');\n", "src/server/example.ts")).toContain("no-console");
  });

  it("allows console.* outside src/server", async () => {
    expect(await lint("console.log('x');\n", "src/components/example.ts")).not.toContain("no-console");
  });
}, 30_000);
