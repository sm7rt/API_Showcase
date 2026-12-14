import { describe, expect, it } from "vitest";
import { createLogger } from "./logger";

function capture(minLevel?: "debug" | "info" | "warn" | "error") {
  const lines: string[] = [];
  const logger = createLogger({
    minLevel,
    write: (line) => lines.push(line),
    now: () => new Date("2026-12-14T00:00:00.000Z"),
  });
  return { logger, lines, parsed: () => lines.map((l) => JSON.parse(l)) };
}

describe("logger", () => {
  it("NFR-5 writes one JSON object per line with time, level and event", () => {
    const { logger, lines, parsed } = capture();
    logger.info("action.run", { provider: "finix", action: "transfers.list", status: 200, durationMs: 42 });
    expect(lines).toHaveLength(1);
    expect(lines[0].endsWith("\n")).toBe(true);
    expect(parsed()[0]).toEqual({
      time: "2026-12-14T00:00:00.000Z",
      level: "info",
      event: "action.run",
      provider: "finix",
      action: "transfers.list",
      status: 200,
      durationMs: 42,
    });
  });

  it("drops entries below the minimum level", () => {
    const { logger, parsed } = capture("warn");
    logger.debug("a");
    logger.info("b");
    logger.warn("c");
    logger.error("d");
    expect(parsed().map((e) => e.event)).toEqual(["c", "d"]);
  });

  it("omits undefined fields and cannot overwrite time, level or event", () => {
    const { logger, parsed } = capture();
    logger.info("x", { requestId: undefined, level: "spoofed", event: "spoofed" });
    expect(parsed()[0]).toEqual({ time: "2026-12-14T00:00:00.000Z", level: "info", event: "x" });
  });
});
